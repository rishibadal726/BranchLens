package com.branchlens.analysis;

import java.util.*;
import java.util.regex.Pattern;
import static com.branchlens.analysis.Summaries.*;
import static com.branchlens.analysis.RepositoryGraph.*;

/** Line-based hints supplement the parser graph. They never create graph nodes or links. */
record SourceNotes(List<Symbol> symbols, Ref note, boolean documentation, String behavior) {
    private static final Pattern DECLARATION = Pattern.compile(
            "^(?:(?:export|default|pub|public|private|protected|final|async|abstract|static|declare)\\s+)*"
            + "(?:class|interface|record|enum|function|def|type|const|let|fn|func)\\s+([\\p{L}_$][\\p{L}\\p{N}_$]{0,79})\\b");
    private static final Pattern JAVA_METHOD = Pattern.compile(
            "^(?:(?:public|private|protected|static|final|abstract|synchronized)\\s+)+[\\w.$<>\\[\\],?]+\\s+(\\w{1,80})\\s*\\(");
    private static final Pattern SQL = Pattern.compile(
            "(?i)^CREATE\\s+(?:UNIQUE\\s+)?(TABLE|VIEW|INDEX)\\s+(?:IF NOT EXISTS\\s+)?(\\w{1,80})\\b");
    private static final Pattern ROUTE = Pattern.compile(
            "^@(?:\\w+\\.(?:get|post|put|delete|patch)|(?:Get|Post|Put|Delete|Patch|Request)Mapping)\\s*\\(\\s*[\"'](/[\\w/{}/.:-]{0,90})[\"']");
    private static final Pattern SUM = Pattern.compile("\\bsum\\((\\w+)\\(\\w+\\) for \\w+ in (\\w+)\\)");
    private static final Pattern DIFFERENCE = Pattern.compile("^return ([\\w.]+) - ([\\w.]+)\\(");
    private static final Pattern FILTER = Pattern.compile("^if (\\w+) in ([\\w.]+)\\.lower\\(\\)");
    private static final Pattern JSX = Pattern.compile("<([A-Z][a-zA-Z0-9]{0,60}|input|button|form|aside|main|section|ul|table)(?=[ /\\n>])");

    static SourceNotes read(Node node, String text, Coverage coverage) {
        var symbols = new ArrayList<Symbol>();
        var actions = new LinkedHashSet<String>();
        var elements = new LinkedHashSet<String>();
        Ref note = null;
        String filename = node.name().toLowerCase(Locale.ROOT);
        boolean doc = filename.matches("readme(\\..*)?") || node.language().equals("Markdown")
                || (node.path().startsWith("docs/") && filename.endsWith(".txt"));
        boolean code = coverage == Coverage.ANALYZED;
        boolean java = node.language().equals("Java");
        boolean loop = text.contains("for ");
        String[] lines = text.split("\\r\\n?|\\n");
        boolean fenced = false;
        for (int i=0; i<lines.length; i++) {
            String line = lines[i].strip();
            if (doc && (line.startsWith("```") || line.startsWith("~~~"))) fenced = !fenced;
            if (line.length()>400 || line.isEmpty() || fenced) continue;
            if (doc && note==null && line.length()>15 && Character.isLetter(line.charAt(0))
                    && line.contains(" ") && !line.startsWith("Copyright "))
                note = new Ref(node.path(),i+1);
            if (node.language().equals("SQL") && symbols.size()<8) {
                var sql = SQL.matcher(line);
                if (sql.find()) {
                    symbols.add(new Symbol(sql.group(2),i+1));
                    actions.add("define the "+sql.group(2)+" "+sql.group(1).toLowerCase(Locale.ROOT));
                }
            }
            if (!code) continue;
            if (line.startsWith("//") || line.startsWith("#") || line.startsWith("/*")
                    || line.startsWith("* ") || line.startsWith("\"\"\"")) {
                if (note==null && line.length()>12) note=new Ref(node.path(),i+1);
                continue;
            }
            if (symbols.size()<8) {
                var match=DECLARATION.matcher(line);
                if (match.find()) symbols.add(new Symbol(match.group(1),i+1));
                else if (java) {
                    var method=JAVA_METHOD.matcher(line);
                    if (method.find()) symbols.add(new Symbol(method.group(1),i+1));
                }
            }
            if (actions.size()<4) {
                var route=ROUTE.matcher(line);
                if (route.find()) actions.add("declare a route for "+route.group(1));
                if (line.startsWith("routes = {")) actions.add("map route names to handlers");
                var filter=FILTER.matcher(line);
                if (loop && filter.find()) actions.add("filter items by looking for "+filter.group(1)+" in the lowercase value of "+filter.group(2));
                else if (line.contains(".filter(") || line.startsWith("if ") && line.contains(" in ") && loop)
                    actions.add("filter values");
                if (line.contains(".sort(")) actions.add("sort results");
                if (line.contains("Math.round(") || line.contains("return round(")) actions.add("round numeric values");
                var sum=SUM.matcher(line);
                if (sum.find()) actions.add("apply "+sum.group(1)+" to each entry in "+sum.group(2)+" and add the results");
                else if (line.contains("sum(") && line.contains(" for ") || line.contains(".reduce(") && line.contains(" + "))
                    actions.add("add values together");
                if (line.contains(".toFixed(")) actions.add("format numbers to a fixed precision");
                var difference=DIFFERENCE.matcher(line);
                if (difference.find()) actions.add("subtract the result of "+difference.group(2)+" from "+difference.group(1));
                else if (line.startsWith("return ") && line.contains(" - ")) actions.add("return the difference between two values");
            }
            if (filename.endsWith("sx")) {
                var tag = JSX.matcher(line);
                while (elements.size()<4 && tag.find()) elements.add(tag.group(1));
            }
        }
        if (!elements.isEmpty()) {
            var components=elements.stream().filter(e->Character.isUpperCase(e.charAt(0))).toList();
            if (!components.isEmpty()) actions.add("render "+names(components,3)+" in the interface");
            else actions.add("render "+names(elements.stream().map(e->"<"+e+">").toList(),3)+" elements");
        }
        String behavior = actions.isEmpty() ? "" : "It appears to "
                + names(actions,3)+".";
        return new SourceNotes(List.copyOf(symbols),note,doc,behavior);
    }
}

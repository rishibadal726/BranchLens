package com.branchlens.analysis;

import java.util.*;
import java.util.stream.Collectors;

import static com.branchlens.analysis.RepositoryGraph.*;

/** Generate once per selection. Documentation and comments stay in the browser as line references. */
public record Summaries(String repository, String architecture, Ref documentation,
                        Map<String,FileSummary> files, Map<String,String> items) {
    public record Ref(String path,int line) {}
    public record Symbol(String name,int line) {}
    public record FileSummary(String role, List<Symbol> declarations, Ref comment) {}

    static String names(Collection<String> input, int limit) {
        var words = input.stream().distinct().limit(limit).toList();
        if (words.size()<2) return String.join("",words);
        return String.join(", ",words.subList(0,words.size()-1))+" and "+words.getLast();
    }

    public static Summaries describe(Map<String,String> sources, RepositoryGraph graph) {
        return describe(sources, graph, SummaryProvider.LOCAL);
    }

    public static Summaries describe(Map<String,String> sources, RepositoryGraph graph, SummaryProvider provider) {
        return new Writer(graph, SummaryProvider.withFallback(provider)).describe(sources);
    }

    private static final class Writer {
        private final RepositoryGraph graph;
        private final SummaryProvider provider;
        private final Map<String,Node> index = new HashMap<>();
        private final List<Node> files = new ArrayList<>(), services = new ArrayList<>();
        private final List<Link> dependencies = new ArrayList<>(), contexts = new ArrayList<>();
        private final Map<String,List<Link>> incident = new HashMap<>();
        private final Map<String,List<String>> tech = new LinkedHashMap<>();
        private final Map<String,List<String>> folders = new TreeMap<>();
        private final Map<String,List<String>> definitions = new HashMap<>();

        Writer(RepositoryGraph graph, SummaryProvider provider) {
            this.graph=graph;
            this.provider=provider;
            for (var n:graph.nodes()) {
                index.put(n.id(),n);
                if (n.kind()==Kind.FILE) {
                    files.add(n);
                    for (int i=n.path().indexOf('/'); i>=0; i=n.path().indexOf('/',i+1))
                        folders.computeIfAbsent(n.path().substring(0,i+1), k->new ArrayList<>()).add(n.path());
                }
                if (n.kind()==Kind.SERVICE) services.add(n);
            }
            for (var l:graph.links()) {
                if (l.basis()!=Basis.STRUCTURAL) {
                    dependencies.add(l);
                    incident.computeIfAbsent(l.from(),key->new ArrayList<>()).add(l);
                    incident.computeIfAbsent(l.to(),key->new ArrayList<>()).add(l);
                }
                if (l.relation().equals("build context")) contexts.add(l);
                if (l.relation().equals("defines"))
                    definitions.computeIfAbsent(l.path(), k->new ArrayList<>()).add(l.to());
            }
            for (var t:graph.technologies()) tech.computeIfAbsent(t.path(), k->new ArrayList<>()).add(t.name());
        }

        String explain(String kind, List<String> facts) {
            return provider.explain(new SummaryProvider.Evidence(kind,facts));
        }

        Summaries describe(Map<String,String> sources) {
            var summaries=new TreeMap<String,FileSummary>();
            var items=new TreeMap<String,String>();
            var behaviors=new HashMap<String,String>();
            Ref documentation=null;
            for (var n:files) {
                var notes=SourceNotes.read(n,sources.get(n.path()),graph.coverage().get(n.path()));
                if (notes.documentation() && notes.note()!=null && (documentation==null ||
                        !n.path().contains("/") && n.name().toLowerCase(Locale.ROOT).startsWith("readme")))
                    documentation=notes.note();
                if (!notes.behavior().isEmpty()) behaviors.put(n.path(),notes.behavior());
                summaries.put(n.path(),new FileSummary(file(n,notes),notes.symbols(),notes.note()));
            }
            folders.forEach((dir,paths)->items.put(dir,folder(dir,paths,summaries)));
            for (var n:services) {
                var facts=new ArrayList<String>();
                var context=contexts.stream().filter(c->c.from().equals(n.id())).findFirst();
                if (context.isPresent()) {
                    String dir=context.get().to();
                    var paths=folders.getOrDefault(dir,List.of());
                    paths.stream().filter(behaviors::containsKey)
                            .filter(p->graph.coverage().get(p)==Coverage.ANALYZED)
                            .findFirst().ifPresent(p->facts.add("The "+index.get("file:"+p).language()
                                    +" code in "+p+" "+behaviors.get(p).replaceFirst("^It appears","appears")));
                    facts.add("Compose builds "+n.name()+" from "+dir+".");
                } else facts.add(n.path()+" defines "+n.name()+" as a service.");
                relationships(facts, Set.of(n.id()), Kind.SERVICE);
                items.put(n.id(),explain("service",facts));
            }
            var roots=folders.keySet().stream().filter(p->p.indexOf('/')==p.length()-1).toList();
            var languages=files.stream().sorted(Comparator.comparing(n->graph.coverage().get(n.path())!=Coverage.ANALYZED)).map(Node::language).filter(l->!l.equals("Unknown")).distinct().toList();
            var markers=tech.values().stream().flatMap(Collection::stream).distinct().toList();
            var facts=new ArrayList<String>();
            if (!languages.isEmpty()) facts.add("This view covers "+files.size()+" selected "+(files.size()==1?"file":"files")+" in "+names(languages,5)+".");
            if (!markers.isEmpty()) facts.add("Project configuration points to "+names(markers,5)+".");
            facts.add(roots.isEmpty() ? "The selected files sit at the repository root."
                    : "The top level includes "+names(roots,4)+".");
            if (services.isEmpty()) {
                var components=graph.nodes().stream().filter(n->n.kind()==Kind.CLASS || n.kind()==Kind.MODULE)
                        .map(Node::name).distinct().toList();
                if (!components.isEmpty()) facts.add("Components in this selection include "+names(components,4)+".");
            }
            var examples=new LinkedHashSet<String>();
            var seen=new HashSet<List<String>>();
            for (var link:dependencies) {
                if (!seen.add(List.of(link.from(),link.to()))) continue;
                String from=index.get(link.from()).name(), to=index.get(link.to()).name();
                examples.add(from+(link.basis()==Basis.DECLARED ? " declares a dependency on " : " appears to use ")
                        +to+" ("+link.path()+":"+link.line()+").");
                if (examples.size()==3) break;
            }
            if (examples.isEmpty()) examples.add("No local dependencies could be resolved in this selection.");
            if (!services.isEmpty()) examples.add("Compose defines services including "+names(services.stream().map(Node::name).toList(),4)+".");
            else if (!dependencies.isEmpty()) examples.add("Follow an arrow to see what a component references. The order in which the code runs may differ.");
            return new Summaries(explain("repository",facts),explain("architecture",List.copyOf(examples)),documentation,summaries,items);
        }

        String file(Node n, SourceNotes notes) {
            var facts=new ArrayList<String>();
            String path=n.path();
            var ids=new LinkedHashSet<>(definitions.getOrDefault(path,List.of()));
            var markers=tech.getOrDefault(path,List.of());
            var symbols=notes.symbols().stream().map(Symbol::name).toList();
            var servicesHere=ids.stream().map(index::get).filter(i->i.kind()==Kind.SERVICE).map(Node::name).toList();
            if (!servicesHere.isEmpty()) {
                facts.add(n.name()+" configures the "+names(servicesHere,4)+" "+(servicesHere.size()==1?"service":"services")+" with Docker Compose.");
                var declared=dependencies.stream().filter(l->ids.contains(l.from()) && l.basis()==Basis.DECLARED)
                        .map(l->index.get(l.from()).name()+" depends on "+index.get(l.to()).name()).distinct().toList();
                if (!declared.isEmpty()) facts.add("It declares that "+names(declared,3)+".");
                if (markers.contains("PostgreSQL")) facts.add("The configuration includes a PostgreSQL image.");
                facts.add("Changes here can affect how these services are built or started.");
            } else if (n.name().equals("go.mod") && graph.coverage().get(path)==Coverage.MANIFEST) {
                facts.add("This file names the Go module. BranchLens uses that name to match local imports to selected packages.");
                facts.add("Changing the module path could require updates to those imports.");
            } else if (!markers.isEmpty()) {
                var packages=markers.stream().filter(s->!s.equals("npm")).toList();
                if (markers.contains("npm")) {
                    facts.add(n.name()+" describes an npm package.");
                    if (!packages.isEmpty()) facts.add("Its listed dependencies include "+names(packages,4)+".");
                    facts.add("Changes to these declarations can affect the packages used by this project.");
                } else {
                    facts.add("The filename "+n.name()+" points to "+names(markers,3)+" configuration.");
                    facts.add("Its settings and their effects have not been analyzed.");
                }
            } else if (notes.documentation()) {
                facts.add(n.name()+" contains project documentation.");
                facts.add(notes.note()==null?"No clear description could be extracted.":"The linked excerpt gives a starting point for understanding this document.");
            } else {
                switch (graph.coverage().get(path)) {
                    case SKIPPED -> facts.add("The analyzer could not read "+n.name()+". See coverage for the reason.");
                    case STRUCTURE_ONLY -> facts.add("Structure mapped. Detailed dependency analysis is unavailable for this file.");
                    case ANALYZED -> {
                        var types=ids.stream().map(index::get).filter(t->t.kind()==Kind.CLASS).map(Node::name).toList();
                        if (!types.isEmpty()) facts.add(n.name()+" defines "+names(types,3)+".");
                        var other=symbols.stream().filter(s->types.stream().noneMatch(t->t.equals(s)||t.endsWith("."+s))).toList();
                        if (!other.isEmpty()) facts.add(n.name()+" contains "+n.language()+" declarations such as "+names(other,3)+".");
                        else if (types.isEmpty()) facts.add(n.name()+" is a "+n.language()+" source file.");
                        String filename=n.name().toLowerCase(Locale.ROOT);
                        if (filename.matches("(main|__main__|app|index)\\..+")) facts.add("Its name suggests a possible entry point.");
                        if (filename.matches("(test_.*|.*[._](spec|test))\\..+") || filename.endsWith("test.java"))
                            facts.add("Its name suggests a test file.");
                    }
                    default -> { }
                }
                if (!notes.behavior().isEmpty()) {
                    facts.remove("Its name suggests a possible entry point.");
                    facts.remove(n.name()+" is a "+n.language()+" source file.");
                    facts.addFirst(notes.behavior().replaceFirst("^It ", "This file "));
                }
                relationships(facts,ids,Kind.FILE);
                if (graph.coverage().get(path)==Coverage.ANALYZED) {
                    if (n.language().equals("Go")) facts.add("Import links point to the only selected file in a package. Other files may contribute to it.");
                    if (n.language().equals("Rust")) facts.add("Links here follow external module declarations. They do not track individual function calls.");
                }
                if (facts.size()==1 && notes.note()==null && notes.behavior().isEmpty()) facts.add("The available evidence does not establish its purpose.");
            }
            return explain("file",facts);
        }

        String folder(String dir,List<String> paths,Map<String,FileSummary> summaries) {
            var facts=new ArrayList<String>();
            var languages=paths.stream().map(p->index.get("file:"+p).language()).distinct().toList();
            facts.add(dir+" contains "+paths.size()+" selected "+(paths.size()==1?"file":"files")+" ("+names(languages,4)+").");
            var builds=contexts.stream().filter(l->l.to().equals(dir)).map(l->index.get(l.from()).name()).toList();
            if (!builds.isEmpty()) facts.addFirst("Compose uses this folder to build "+names(builds,3)+".");
            {
                var names=paths.stream().map(p->index.get("file:"+p).name()).toList();
                String role=switch(index.get(dir).name().toLowerCase(Locale.ROOT)) {
                    case "src","lib" -> "project source";
                    case "test","tests","spec" -> "automated tests";
                    case "doc","docs" -> "documentation";
                    default -> "";
                };
                if (!role.isEmpty()) facts.add("Its name suggests it holds "+role+".");
                var symbols=paths.stream().flatMap(p->summaries.get(p).declarations().stream())
                        .map(Symbol::name).distinct().toList();
                if (languages.equals(List.of("SQL")) && !symbols.isEmpty())
                    facts.add("Its SQL statements define database objects including "+names(symbols,3)+".");
                else if (!symbols.isEmpty()) facts.add("Declarations here include "+names(symbols,3)+".");
                else facts.add("Files here include "+names(names,3)+".");
            }
            var ids=paths.stream().flatMap(p->definitions.getOrDefault(p,List.of()).stream()).collect(Collectors.toSet());
            relationships(facts,ids,Kind.FOLDER);
            if (!builds.isEmpty()) {
                var servicesInFolder=contexts.stream().filter(l->l.to().equals(dir)).map(Link::from).collect(Collectors.toSet());
                var related=dependencies.stream().filter(l->servicesInFolder.contains(l.from()))
                        .map(l->index.get(l.from()).name()+" depends on "+index.get(l.to()).name()).distinct().toList();
                if (!related.isEmpty()) facts.add("In the service configuration, "+names(related,2)+".");
            }
            if (facts.size()==2 && builds.isEmpty()) facts.add("Its broader role is unclear from the selected files.");
            return explain("folder",facts);
        }

        void relationships(List<String> facts, Set<String> ids, Kind kind) {
            boolean service = kind==Kind.SERVICE;
            var outgoing=new LinkedHashSet<String>();
            var incoming=new LinkedHashSet<String>();
            for (var id:ids) for (var link:incident.getOrDefault(id,List.of())) {
                boolean from=ids.contains(link.from()), to=ids.contains(link.to());
                if (from==to) continue;
                Node target=index.get(from?link.to():link.from());
                (from?outgoing:incoming).add(service?target.name():target.path());
            }
            if (service) {
                var name=index.get(ids.iterator().next()).name();
                if (!incoming.isEmpty()) {
                    String users=names(incoming,3)+(incoming.size()==1?" depends":" depend")+" on "+name;
                    facts.add("In the configuration, "+users
                            +(outgoing.isEmpty() ? "." : ", which depends on "+names(outgoing,3)+"."));
                } else if (!outgoing.isEmpty()) facts.add("In the configuration, "+name+" depends on "+names(outgoing,3)+".");
                if (outgoing.isEmpty() && incoming.isEmpty()) facts.add("No service dependencies were declared in this selection.");
                return;
            }
            if (!outgoing.isEmpty()) {
                String action = kind==Kind.FOLDER ? "Files here reference " : "It references ";
                facts.add(action+names(outgoing,3)+".");
            }
            if (!incoming.isEmpty()) facts.add("Changes here could affect "+names(incoming,3)+" directly.");
        }
    }
}

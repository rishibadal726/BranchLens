package com.branchlens.analysis;

import com.branchlens.analysis.JavaAnalyzer.Edge;
import com.branchlens.analysis.JavaAnalyzer.Evidence;
import com.branchlens.analysis.JavaAnalyzer.TypeInfo;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class JavaAnalyzerTest {
    private final JavaAnalyzer analyzer = new JavaAnalyzer();

    @Test
    void checkoutHasExactlyTwoDirectLinksWithLineNumbers() throws IOException {
        var result = analyzer.analyze(Demo.checkoutSources());
        String controller = "fixtures/checkout/CheckoutController.java";
        String service = "fixtures/checkout/OrderService.java";

        assertEquals(List.of(
                new TypeInfo("checkout.CheckoutController", controller, 3),
                new TypeInfo("checkout.OrderService", service, 3),
                new TypeInfo("checkout.PriceRules", "fixtures/checkout/PriceRules.java", 3)
        ), result.nodes());
        assertEquals(List.of(
                new Edge("checkout.CheckoutController", "checkout.OrderService",
                        List.of(new Evidence("field", controller, 4))),
                new Edge("checkout.OrderService", "checkout.PriceRules",
                        List.of(new Evidence("field", service, 4)))
        ), result.edges());
        assertTrue(result.warnings().isEmpty());
    }

    @Test
    void groupsImportedAndQualifiedUsesOfTheSameType() {
        var result = analyzer.analyze(Map.of(
                "Item.java", "package shop; record Item() {}",
                "Cart.java", """
                        package app;
                        import shop.Item;
                        class Cart {
                            Item replace(shop.Item item) {
                                return new Item();
                            }
                        }
                        """));
        assertEquals(List.of(new Edge("app.Cart", "shop.Item", List.of(
                new Evidence("return", "Cart.java", 4),
                new Evidence("parameter", "Cart.java", 4),
                new Evidence("new", "Cart.java", 5)
        ))), result.edges());
    }

    @Test
    void recognizesInheritanceAndInterfaces() {
        var result = analyzer.analyze(Map.of("Types.java", """
                interface Named {}
                class Base {}
                class Child extends Base implements Named {}
                enum Color implements Named { RED }
                """));
        assertEquals(List.of(
                new Edge("Child", "Base", List.of(new Evidence("extends", "Types.java", 3))),
                new Edge("Child", "Named", List.of(new Evidence("implements", "Types.java", 3))),
                new Edge("Color", "Named", List.of(new Evidence("implements", "Types.java", 4)))
        ), result.edges());
    }

    @Test
    void skipsWildcardOnlyExternalAndSelfReferences() {
        var result = analyzer.analyze(Map.of(
                "Item.java", "package shop; class Item {}",
                "Cart.java", "package app; import shop.*; class Cart { Item item; String id; Cart other; }"));
        assertEquals(2, result.nodes().size());
        assertTrue(result.edges().isEmpty());
    }

    @Test
    void warnsAboutBadSyntaxAndDuplicateNamesWithoutGuessing() {
        var result = analyzer.analyze(Map.of(
                "Broken.java", "class {",
                "First.java", "class Price {}",
                "Second.java", "class Price {}",
                "Cart.java", "class Cart { Price price; }"));
        assertEquals(List.of(new TypeInfo("Cart", "Cart.java", 1)), result.nodes());
        assertTrue(result.edges().isEmpty());
        assertEquals(List.of("Could not parse Broken.java", "Duplicate type Price in Second.java"),
                result.warnings());
    }

    @Test
    void doesNotMistakeTypeParametersOrThrownExceptionsForDependencies() {
        var result = analyzer.analyze(Map.of("Box.java", """
                class T {}
                class Problem extends Exception {}
                class Box<T> {
                    T value;
                    void check() throws Problem {}
                }
                """));
        assertEquals(3, result.nodes().size());
        assertTrue(result.edges().isEmpty());
    }

    @Test
    void ignoresCommentsStringsAndNestedClassFields() {
        var result = analyzer.analyze(Map.of("Example.java", """
                class B {}
                class A {
                    // B field;
                    String text = "new B()";
                    class Inner { B field; }
                }
                """));
        assertEquals(2, result.nodes().size());
        assertTrue(result.edges().isEmpty());
    }
}

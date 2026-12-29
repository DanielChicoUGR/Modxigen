package animals.big;

/** A zoo. */
public class Zoo extends Place implements Open {
    /** Sizes. */
    public enum Size { SMALL, LARGE }
    /** Feeds {@code n} animals, if {@literal n < 10}. @param n How many. @throws IllegalStateException At night. */
    public final void feed(int n) throws IllegalStateException {}
}

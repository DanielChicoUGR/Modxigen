/** @file
 *  Plain C. */

/** Old style point. */
typedef struct point {
    int x; /**< Across. */
    int y; /**< Down. */
} point_t;

/** Colours. */
enum colour { RED, GREEN = 2 };

static int counter; /**< Private to this file. */

/** Adds one. @return The new value. */
static int bump(void) { return ++counter; }

/** Uses it. @param[out] p Point to move. @param n Times. */
void move(point_t *p, int n) { while (n--) p->x = bump(); }

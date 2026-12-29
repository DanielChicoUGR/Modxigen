#include "names.hpp"

/** A Qt widget. */
class Widget : public QObject {
    Q_OBJECT
    /** Its text. */
    Q_PROPERTY(QString text READ text WRITE setText NOTIFY changed)
public slots:
    void refresh();  ///< Paints again.
signals:
    void changed();  ///< The text changed.
};

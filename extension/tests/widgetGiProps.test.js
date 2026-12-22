// Statically checks every `new St.X({ ... })` construct-dict in lib/widget.js
// against the real St GObject properties, via introspection only — never
// instantiates an actual actor, which requires a live Clutter context (a
// running Shell) and aborts the process outside of one.
import St from 'gi://St';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';

const CLASSES = { BoxLayout: St.BoxLayout, Label: St.Label, DrawingArea: St.DrawingArea };

function giPropertyNames(klass) {
    return new Set(GObject.Object.list_properties.call(klass).map((p) => p.get_name()));
}

const [, sourceBytes] = GLib.file_get_contents('extension/lib/widget.js');
const source = new TextDecoder('utf-8').decode(sourceBytes);

const constructorPattern = /new (St\.\w+)\(\{([^}]*)\}\)/g;
const failures = [];
let match;
while ((match = constructorPattern.exec(source))) {
    const [, classExpr, propsBlock] = match;
    const className = classExpr.replace('St.', '');
    const klass = CLASSES[className];
    if (!klass) {
        continue;
    }
    const propNames = giPropertyNames(klass);
    const usedProps = [...propsBlock.matchAll(/(\w+)\s*:/g)].map((m) => m[1]);
    for (const prop of usedProps) {
        const giName = prop.replace(/_/g, '-');
        if (!propNames.has(giName)) {
            failures.push(`${classExpr} has no property '${prop}' (checked as '${giName}')`);
        }
    }
}

if (failures.length > 0) {
    throw new Error(failures.join('; '));
}

print('All widget.js GI construct-property checks passed');

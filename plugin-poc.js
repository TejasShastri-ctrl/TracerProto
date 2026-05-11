const babel = require('@babel/core');

//The Mock Tracer Runtime, represents the library that would live in the browser
class FlowTracer {
  constructor() {
    this.stack = [];
    this.events = [];
    this.counter = 0;
  }

  enter(functionName) {
    const id = ++this.counter;
    const event = {
      id,
      name: functionName,
      start: Date.now(),
      children: []
    };

    if (this.stack.length > 0) {
      //nested call, add it to the parent's children
      const parent = this.stack[this.stack.length - 1];
      parent.children.push(event);
    } else {
      // a root level call
      this.events.push(event);
    }

    this.stack.push(event);
    return id;
  }

  exit(id) {
    const event = this.stack.pop();
    if (event && event.id === id) {
      event.end = Date.now();
      event.durationMs = event.end - event.start;
    }
  }

  printTimeline() {
    console.log(JSON.stringify(this.events, null, 2));
  }
}








const code = `
function performComplexAction() {
  function validate() {
    let isValid = true;
    return isValid;
  }

  function saveData() {
    // mock save
    let x = 0;
    for(let i=0; i<1000000; i++) { x++ } // fake delay
  }

  const handleUserClick = () => {
    validate();
    saveData();
  };

  handleUserClick();
}
`;

// custom babel plugin
function tracerPlugin({ types: t }) {
  return {
    visitor: {
      Function(path) {
        let functionName = '';

        if (path.node.id) {
            functionName = path.node.id.name;
        } else if (
            path.parentPath.isVariableDeclarator() &&
            path.parentPath.node.id.name
        ) {
            functionName = path.parentPath.node.id.name;
        }

        // Let's trace any function for this demo (or filter by specific names)
        if (functionName) {
          
          // Generate: const _traceId = Tracer.enter("functionName");
          const enterCall = t.variableDeclaration("const", [
            t.variableDeclarator(
              t.identifier("_traceId"),
              t.callExpression(
                t.memberExpression(t.identifier("Tracer"), t.identifier("enter")),
                [t.stringLiteral(functionName)]
              )
            )
          ]);

          // Generate: Tracer.exit(_traceId);
          const exitCall = t.expressionStatement(
            t.callExpression(
              t.memberExpression(t.identifier("Tracer"), t.identifier("exit")),
              [t.identifier("_traceId")]
            )
          );

          // Wrapping the original body in a try...finally block
          // try { ...original code... } finally { Tracer.exit(_traceId); }
          if (path.node.body.type === 'BlockStatement') {
            const tryStatement = t.tryStatement(
              path.node.body,
              null, // no catch
              t.blockStatement([exitCall]) // finally block
            );

            // Replace the function body with new structure
            path.get('body').replaceWith(t.blockStatement([enterCall, tryStatement]));
          }
        }
      }
    }
  };
}

// transform the code
const output = babel.transformSync(code, {
  plugins: [tracerPlugin],
});

console.log(" ---------------------- INSTRUMENTED CODE -----------------------------");
console.log(output.code);
console.log("\n EXECUTING INSTRUMENTED CODE -----------------------");

//execute instrumentd code
global.Tracer = new FlowTracer(); // Make it available globally for the eval
eval(output.code); 
performComplexAction(); // Trigger code

console.log("\n  TIMELINE RESULT ----------------------------------");
global.Tracer.printTimeline();

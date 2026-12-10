export const BLOCK_GUIDE = `# Block notation

Literals: "text", 12, true, [list items]. null leaves a socket empty.

## Top level (what "blocks" arrays contain)
{"event":"Button1.Click","do":[statements]}
{"anyEvent":"Button.Click","do":[...]}              variables: component, notAlreadyHandled, then the event's own
{"global":"tasks","value":[]}
{"procedure":"render","params":["x"],"do":[...]}
{"procedure":"double","params":["x"],"returns":expr}
Event parameters are variables inside "do", under the names describe_component shows.

## Statements
{"set":"Label1.Text","to":expr}
{"setVar":"global tasks","to":expr}                 locals and parameters have no "global " prefix
{"call":"TinyDB1.StoreValue","args":[expr,expr]}
{"callProcedure":"render","args":[expr]}
{"if":expr,"then":[...],"elseIf":[{"if":expr,"then":[...]}],"else":[...]}
{"local":{"i":1},"do":[...]}

## Values
{"get":"TextBox1.Text"}   {"var":"global tasks"}   {"component":"Button1"}
{"option":"FileScope.Shared"}                       a choice of a dropdown; describe_component shows where they fit
{"call":"TinyDB1.GetValue","args":["tasks",[]]}     methods that return a value
{"callProcedure":"double","args":[2]}
{"local":{"i":1},"return":expr}
{"do":[statements],"return":expr}

Where describe_component shows a dropdown for a number or Enum, the name of the choice alone also works: {"set":"Screen1.AlignHorizontal","to":"Center"}
Compare with one like this: {"block":"logic_compare","fields":{"OP":"EQ"},"inputs":{"A":{"var":"edge"},"B":{"option":"Direction.North"}}}

## Any component of a type
{"getAny":"Button.Text","of":expr}  {"setAny":"Button.Text","of":expr,"to":expr}  {"callAny":"TextBox.HideKeyboard","of":expr}

## Every other built-in block
{"block":"type","fields":{...},"inputs":{...},"items":[...]}
Use describe_blocks for the fields and inputs of each type. Blocks with a variable number of sockets take "items".
{"block":"text_join","items":["Hi ",{"var":"name"}]}
{"block":"math_compare","fields":{"OP":"GT"},"inputs":{"A":{"var":"x"},"B":0}}
{"block":"logic_operation","fields":{"OP":"AND"},"items":[expr,expr]}
{"block":"lists_add_items","inputs":{"LIST":{"var":"global tasks"}},"items":["new"]}
{"block":"controls_forEach","fields":{"VAR":"item"},"inputs":{"LIST":expr,"DO":[statements]}}
{"block":"lists_map","fields":{"VAR":"item"},"inputs":{"LIST":expr,"TO":expr}}
{"block":"color_red"}

## Extras
"comment":"..." works on any object. Top-level blocks may have "x" and "y"; otherwise they are placed automatically.
{"xml":"<block type=...>...</block>"} inserts raw Blockly XML, unchecked. read_blocks returns it for blocks the notation cannot express.
{"stack":[statements]} is a loose group that is not attached to an event.
List indexes start at 1.
`;

import type { Node as SyntaxNode } from 'web-tree-sitter';
import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { ExtractorContext, LanguageExtractor } from '../tree-sitter-types';

/**
 * Whether a function body contains an `await` expression (GDScript has no
 * `async` keyword: a function becomes a coroutine when it awaits).
 */
function containsAwait(node: SyntaxNode): boolean {
  const stack: SyntaxNode[] = [...node.namedChildren];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.type === 'await_expression') return true;
    for (const child of current.namedChildren) {
      if (child) stack.push(child);
    }
  }
  return false;
}

/** Strip the surrounding quotes from a GDScript string literal. */
function unquote(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length >= 2 && (trimmed[0] === '"' || trimmed[0] === "'") && trimmed[trimmed.length - 1] === trimmed[0]) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** Read the target of an `extends_statement` (a type name or a script path). */
function extendsTarget(statement: SyntaxNode, source: string): string | undefined {
  const target = statement.namedChildren.find((c: SyntaxNode) => c.type === 'type' || c.type === 'string');
  if (!target) return undefined;
  const text = target.type === 'string' ? unquote(getNodeText(target, source)) : getNodeText(target, source).trim();
  return text || undefined;
}

function fileStem(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  return base.replace(/\.gd$/i, '') || base;
}

function emitExtends(ctx: ExtractorContext, classId: string, name: string, at: SyntaxNode): void {
  ctx.addUnresolvedReference({
    fromNodeId: classId,
    referenceName: name,
    referenceKind: 'extends',
    filePath: ctx.filePath,
    line: at.startPosition.row + 1,
    column: at.startPosition.column,
  });
}

export const gdscriptExtractor: LanguageExtractor = {
  functionTypes: ['function_definition', 'constructor_definition'],
  classTypes: ['class_definition'],
  methodTypes: ['function_definition', 'constructor_definition'],
  interfaceTypes: [],
  structTypes: [],
  enumTypes: ['enum_definition'],
  enumMemberTypes: ['enumerator'],
  typeAliasTypes: [],
  importTypes: [], // preload()/load() are calls — handled in visitNode/extractImport
  callTypes: ['call', 'attribute_call'],
  variableTypes: [
    'variable_statement',
    'const_statement',
    'export_variable_statement',
    'onready_variable_statement',
  ],
  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  returnField: 'return_type',

  resolveName: (node) => {
    // Constructors are written `func _init(...)` and parse as their own node.
    if (node.type === 'constructor_definition') return '_init';
    return undefined;
  },

  getSignature: (node, source) => {
    const params = getChildByField(node, 'parameters');
    const returnType = getChildByField(node, 'return_type');
    if (!params) return undefined;
    let sig = getNodeText(params, source);
    if (returnType) sig += ' -> ' + getNodeText(returnType, source).trim();
    return sig;
  },

  getReturnType: (node, source) => {
    const returnType = getChildByField(node, 'return_type');
    if (!returnType) return undefined;
    const text = getNodeText(returnType, source).trim();
    // Only a class type is useful for chained receiver inference.
    return /^[A-Za-z_]\w*$/.test(text) && /^[A-Z]/.test(text) ? text : undefined;
  },

  isStatic: (node) => node.namedChildren.some((c: SyntaxNode) => c.type === 'static_keyword'),

  isAsync: (node) => {
    const body = getChildByField(node, 'body');
    return body ? containsAwait(body) : false;
  },

  isConst: (node) => node.type === 'const_statement',

  visitNode: (node, ctx) => {
    const source = ctx.source;

    // The script itself is the top-level class: named from `class_name`, or
    // from the file stem when the script declares none.
    if (node.type === 'source') {
      const classStatement = node.namedChildren.find((c: SyntaxNode) => c.type === 'class_name_statement');
      const nameNode = classStatement ? getChildByField(classStatement, 'name') : null;
      const className = nameNode ? getNodeText(nameNode, source).trim() : fileStem(ctx.filePath);
      const scriptNode = ctx.createNode('class', className, classStatement ?? node);
      if (!scriptNode) return false;

      // `class_name Player` may carry its own `extends`; otherwise the file has
      // a top-level `extends` statement.
      const classExtends = classStatement ? getChildByField(classStatement, 'extends') : null;
      const topExtends = node.namedChildren.find(
        (c: SyntaxNode) => c.type === 'extends_statement'
      );
      for (const statement of [classExtends, topExtends]) {
        if (!statement) continue;
        const target = extendsTarget(statement, source);
        if (target) emitExtends(ctx, scriptNode.id, target, statement);
      }

      ctx.pushScope(scriptNode.id);
      for (const child of node.namedChildren) {
        if (!child) continue;
        if (child.type === 'class_name_statement' || child.type === 'extends_statement') continue;
        ctx.visitNode(child);
      }
      ctx.popScope();
      return true;
    }

    // Signals are member events; model them as properties with their parameter
    // signature.
    if (node.type === 'signal_statement') {
      const nameNode = getChildByField(node, 'name');
      if (!nameNode) return false;
      const name = getNodeText(nameNode, source).trim();
      if (!name) return false;
      const params = getChildByField(node, 'parameters');
      ctx.createNode('property', name, node, {
        signature: params ? getNodeText(params, source).trim() : undefined,
      });
      return true;
    }

    return false;
  },

  extractImport: (node, source) => {
    if (node.type !== 'call') return null;
    const callee = node.namedChild(0);
    if (!callee || callee.type !== 'identifier') return null;
    const calleeName = getNodeText(callee, source).trim();
    if (calleeName !== 'preload' && calleeName !== 'load') return null;
    const args = getChildByField(node, 'arguments') ?? node.namedChild(1);
    const stringArg = args?.namedChildren.find((c: SyntaxNode) => c.type === 'string');
    if (!stringArg) return null;
    const moduleName = unquote(getNodeText(stringArg, source));
    if (!moduleName) return null;
    return {
      moduleName,
      signature: getNodeText(node, source).trim(),
    };
  },
};

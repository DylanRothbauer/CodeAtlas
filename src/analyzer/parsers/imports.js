import ts from 'typescript'
import { parse } from '@vue/compiler-sfc'

const typeBindings = (bindings) =>
  bindings &&
  (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
  bindings.elements.length > 0 &&
  bindings.elements.every((item) => item.isTypeOnly)

export function extract(file, text, report) {
  const imports = []
  function script(name, source, offset) {
    const ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest)
    const line = (pos) =>
      offset + ast.getLineAndCharacterOfPosition(pos).line + 1
    for (const error of ast.parseDiagnostics)
      report(
        'syntax',
        ts.flattenDiagnosticMessageText(error.messageText, ' '),
        line(error.start),
      )
    function visit(node) {
      let kind, spec
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause
        kind =
          clause?.isTypeOnly ||
          (!clause?.name && typeBindings(clause?.namedBindings))
            ? 'type'
            : 'static'
        spec = node.moduleSpecifier
      } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
        kind =
          node.isTypeOnly || typeBindings(node.exportClause)
            ? 'type'
            : 'reexport'
        spec = node.moduleSpecifier
      } else if (ts.isCallExpression(node)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword)
          kind = 'dynamic'
        else if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'
        )
          kind = 'require'
        spec = node.arguments[0]
      } else if (ts.isImportTypeNode(node)) {
        kind = 'type'
        spec = node.argument.literal
      } else if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference)
      ) {
        kind = node.isTypeOnly ? 'type' : 'require'
        spec = node.moduleReference.expression
      }
      if (kind) {
        const at = line(node.getStart(ast))
        if (spec && ts.isStringLiteralLike(spec) && spec.text)
          imports.push({ kind, line: at, specifier: spec.text })
        else
          report(
            'unsupported-import',
            'Expected a literal module specifier',
            at,
          )
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
  if (!file.endsWith('.vue')) script(file, text, 0)
  else {
    const { descriptor, errors } = parse(text, {
      filename: file,
      sourceMap: false,
      ignoreEmpty: false,
    })
    for (const error of errors)
      report('vue-syntax', error.message, error.loc?.start.line)
    for (const block of [descriptor.script, descriptor.scriptSetup]) {
      if (!block) continue
      const lang = block.lang || 'js'
      if (block.src)
        imports.push({
          kind: 'static',
          line: block.loc.start.line,
          specifier: block.src,
        })
      else if (['js', 'ts', 'jsx', 'tsx'].includes(lang))
        script(file + '.' + lang, block.content, block.loc.start.line - 1)
      else
        report(
          'unsupported-language',
          'Unsupported script language ' + lang,
          block.loc.start.line,
        )
    }
  }
  return imports
}

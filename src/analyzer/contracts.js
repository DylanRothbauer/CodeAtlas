/**
 * @typedef {Object} GraphNode
 * @property {string} id - Stable repository-relative path or external package ID.
 * @property {'file'|'module'|'external'} kind
 * @property {string} label
 * @property {string} [path]
 * @property {string} [parentId]
 */
/**
 * @typedef {Object} GraphEdge
 * @property {string} source
 * @property {string} target
 * @property {'static'|'dynamic'|'reexport'|'require'|'type'} kind
 * @property {{path:string,line:number,specifier:string}[]} evidence
 */
/**
 * @typedef {Object} AnalysisSnapshot
 * @property {number} schemaVersion
 * @property {string} analyzerVersion
 * @property {string} commitSha
 * @property {GraphNode[]} nodes
 * @property {GraphEdge[]} edges
 * @property {{supportedFiles:number,ignoredFiles:number,unsupportedFiles:number}} [sourceSummary]
 * @property {string[][]} cyclicComponents
 * @property {{source:string,target:string,count:number}[]} moduleEdges
 * @property {{id:string,incoming:number,outgoing:number}[]} coupling
 * @property {{code:string,path?:string,line?:number,message:string}[]} diagnostics
 * @property {{files:number,internalEdges:number,unresolvedImports:number,cyclicComponents:number}} metrics
 */
export {}

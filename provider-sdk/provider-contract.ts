/** SDK 0.2. Page-local objects only. Never serialize a Page or DOM element. */
export type Definition = {
  provider: string; rootUrl: string; conversationPrefix: string;
  idGrammar?: {alphabet:string; first?:string; minLength:number; maxLength:number};
  capabilities: {
    reviewAttachments: boolean;
    messageIdentity: 'document-scoped' | 'provider-stable' | 'fallback-allowed';
    assistantCompletion: 'required' | 'optional';
    responseAccess: 'dom-only' | 'custom-or-dom-fallback';
  };
};
export type Identity = {provider:string; conversationUrl:string|null; conversationId:string|null; title:string};
export type MessageId = {id:string; kind:'DOCUMENT_LOCAL'|'PROVIDER_STABLE'; source:string};
export type Message = {provider?:string; id:string; role:'user'|'assistant'; text:string; index:number; element:Element;
  container?:Element; identity?:MessageId};
export type SubmitContext = {attemptId?:string; attachment?:unknown;
  assertCanMutate:()=>void; observe?:(event:string,details?:Record<string,unknown>)=>void};
export type Inspection = {status:'READY'|'SESSION_AUTH_REQUIRED'|'UI_CONTRACT_CHANGED';
  composerPresent:boolean; composerEmpty?:boolean|null; generating?:boolean;
  /** Required for fresh sequential-query preflight. Unknown is not empty. */
  attachmentsPresent?:boolean|null; attachmentCount?:number|null};
export interface Page {
  provider:string;
  rootUrl:string;
  matches(url:unknown):boolean;
  canonicalizeUrl(url:unknown):string|null;
  conversationIdFromUrl(url:unknown):string|null;
  assertContract():true;
  identifyPage():Identity|null;
  readConversationIdentity():Identity;
  detectAuthentication():string|null;
  detectComposer():{present:boolean; empty:boolean|null; element:Element|null};
  findSendControl():{state:'ENABLED'|'DISABLED'|'CONFIRMED_EMPTY_COMPOSER'|'UNKNOWN'};
  /** Resolves on attempted submission; caller must verify acceptance. */
  submitPrompt(text:string, signal:AbortSignal|undefined, context:SubmitContext):Promise<void>;
  readMessages():readonly Message[];
  detectGeneration():boolean;
  cancelGeneration():boolean;
  extractAssistantResponse(element:Element):string;
  inspectPageState(options?:{includeDiagnostics?:boolean}):Inspection;
  evidence():Readonly<Record<string,unknown>>;
  resetEvidence():void;
  mutationRoot():Element|null;
  supportsReviewAttachments?:boolean;
  identifyMessage?(container:Element,selectedId?:string|null):MessageId|null;
  assistantCompletion?(element?:Element|null):string|null|undefined;
  readResponseAccess?(message:Message,context:{requestId:string;expected:unknown}):
    {text:string;accessMethod:string}|Promise<{text:string;accessMethod:string}>;
}
export type Fingerprint = {utf8Bytes:number;sha256:string};
export interface PlainUtilities {
  utf8Fingerprint(text:string):Promise<Fingerprint>;
  receivedDiff(text:string):Promise<Fingerprint|null>;
}
export type RegisteredPlainPage = Readonly<Page & PlainUtilities>;
export type Builder = (spec:Definition, doc:Document)=>Page;

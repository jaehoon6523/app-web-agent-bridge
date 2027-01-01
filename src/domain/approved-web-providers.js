// Trusted build input. Add approved web providers here.
export const approved = [
  {provider:"CHATGPT_WEB", rootUrl:"https://chatgpt.com/", route:"legacy-thread",
    sharedContentGroup:true, enabledWorkflows:["plain","review"], recovery:"chatgpt-stable-pair",
    capabilities:{reviewAttachments:true,assistantCompletion:"optional",messageIdentity:"fallback-allowed",responseAccess:"dom-only"},
    scripts:["runtime/providers/chatgpt-page.js"]},
  {provider:"CLAUDE_WEB", rootUrl:"https://claude.ai/new", route:"/chat/", idGrammar:"raw-segment",
    sharedContentGroup:true, enabledWorkflows:["plain","review"], recovery:"claude-pair",
    capabilities:{reviewAttachments:false,assistantCompletion:"optional",messageIdentity:"fallback-allowed",responseAccess:"dom-only"},
    scripts:["runtime/learned-composer.js","runtime/providers/claude-page.js"]},
];

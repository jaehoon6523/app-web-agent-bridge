// Trusted build input. Add approved web providers here.
export const approved = [
  {provider:"CHATGPT_WEB", rootUrl:"https://chatgpt.com/", route:"legacy-thread",
    sharedContentGroup:true, enabledWorkflows:["plain","review"], recovery:"chatgpt-legacy",
    scripts:["runtime/providers/chatgpt-page.js"]},
  {provider:"CLAUDE_WEB", rootUrl:"https://claude.ai/new", route:"/chat/",
    sharedContentGroup:true, enabledWorkflows:["plain","review"], recovery:"claude-pair",
    scripts:["runtime/learned-composer.js","runtime/providers/claude-page.js"]},
];

// Questions and answers, from docs/faq.md plus the questions people ask about clients and the API.
// Answers are HTML (links allowed); FAQPage JSON-LD gets the text only. `home: true` also shows on the start page.
import { SF_SITE } from './layout.mjs';

export const FAQ = [
  {
    id: 'official',
    home: true,
    q: 'Is this an official WeightWatchers API?',
    a: 'No. WeightWatchers has no public API. This is an independent open source project, not affiliated with, endorsed by or supported by WW International, Inc. It uses the private API behind the WW apps with your own sign-in. No WW logo is used.',
  },
  {
    id: 'account',
    home: true,
    q: 'Can my WeightWatchers account get restricted?',
    a: 'Possibly. Using the private API may violate the WeightWatchers Terms of Service, and WW could restrict an account for it. Use it at your own risk, not on an account you cannot afford to lose, and not for bulk or commercial access.',
  },
  {
    id: 'chatgpt',
    home: true,
    q: 'Does it work with ChatGPT?',
    a: 'Not as a ChatGPT connector. ChatGPT only talks to remote MCP servers over HTTPS with OAuth, and this project runs on your own computer and holds nobody else’s sign-in. OpenAI’s Codex works, because it starts local MCP servers over stdio, and so do Claude Desktop, Claude Code, Cursor and VS Code. See <a class="link" href="/setup/">Setup</a>.',
  },
  {
    id: 'clients',
    q: 'Which AI clients can use it?',
    a: 'Any client that starts MCP servers over stdio: Claude Desktop (with a one-click extension), Claude Code, Cursor, VS Code with Copilot in agent mode, Codex and others. Tools that speak HTTP, such as n8n, use the <a class="link" href="/http-api/">local HTTP API</a>, which also serves MCP over HTTP at <code>/mcp</code>.',
  },
  {
    id: 'data',
    home: true,
    q: 'Where does my data go?',
    a: 'From your computer to WeightWatchers (<code>auth.weightwatchers.&lt;region&gt;</code>, <code>cmx.weightwatchers.&lt;region&gt;</code>, <code>api.ww.com</code>) and nowhere else. There is no server run by this project and no telemetry. Tool results such as points, diary entries and weight go to your AI client and from there to its model provider, so pick one you are comfortable sharing health data with.',
  },
  {
    id: 'password',
    home: true,
    q: 'Where is my password stored?',
    a: 'Nowhere by default. It is sent to WeightWatchers to sign in and then dropped; only a session token is kept in <code>~/.weightwatchers/auth.json</code> (mode 600). For unattended renewal you can opt into the system credential store with <code>ww login --save-password</code>, or set <code>WW_EMAIL</code> and <code>WW_PASSWORD</code> on a server.',
  },
  {
    id: 'sign-in-again',
    q: 'Why does it ask me to sign in again every few hours?',
    a: 'The WW session lasts a few hours. Without a stored password the client cannot renew it after that. Sign in with <code>--save-password</code>, or set <code>WW_EMAIL</code> and <code>WW_PASSWORD</code>. Details in <a class="link" href="/troubleshooting/#the-ww-session-has-expired-sign-in-again">Troubleshooting</a>.',
  },
  {
    id: 'estimate',
    home: true,
    q: 'Does the assistant estimate points?',
    a: 'It should not, and the tools tell it so. For a recipe it searches each ingredient in the WW food database and saves the recipe in your account with <a class="link" href="/tools/#ww_create_my_recipe"><code>ww_create_my_recipe</code></a>, so WeightWatchers computes the points itself. <a class="link" href="/tools/#ww_calculate_points"><code>ww_calculate_points</code></a> uses the WW formula for raw nutrition values.',
  },
  {
    id: 'create',
    q: 'Can it create recipes, foods and meals?',
    a: 'Yes: <code>ww_create_my_recipe</code>, <code>ww_create_my_food</code> and <code>ww_create_my_meal</code> create them in your WW account, so WW computes the points. Deleting is soft: the object is marked inactive and stays readable by its ID. Anything not covered can be reached with <code>ww_api_call</code>, with no safety net. All of them are on the <a class="link" href="/tools/">tools page</a>.',
  },
  {
    id: 'samsung-food',
    q: 'Can I use recipes from Samsung Food?',
    a: `Yes, by running <a class="link" href="${SF_SITE}" data-track="sister_site_clicked">Unofficial Samsung Food MCP</a> next to this server. The assistant reads the recipe there, saves it here so WW works out the points, and tracks a serving. The two projects do not depend on each other and share only what the assistant passes between them.`,
  },
  {
    id: 'regions',
    home: true,
    q: 'Does it work outside Germany?',
    a: 'Only region <code>de</code> (weightwatchers.de) is tested. Other WW markets (<code>com</code>, <code>co.uk</code>, <code>fr</code>, <code>nl</code>, <code>be</code>, <code>ch</code>, <code>com.au</code>, <code>ca</code>) are accepted with <code>WW_REGION</code> and are experimental.',
  },
  {
    id: 'social-login',
    q: 'Does it work with a Google or Apple login?',
    a: 'No. Sign-in needs a WeightWatchers account with e-mail and password; social logins are not supported.',
  },
  {
    id: 'node-api',
    q: 'Is there a WeightWatchers API for Node.js?',
    a: 'Not an official one. The <a class="link" href="/library/">library in this project</a> is an unofficial Node.js client for the private API: a <code>WeightWatchers</code> class with methods for the day, the diary, food search, recipes, foods, meals, water, activity and weight. It runs on Node.js 20 or newer, on a server or your own machine.',
  },
  {
    id: 'browser',
    home: true,
    q: 'Can I call it from a web page?',
    a: 'Not directly. The WW API sends no CORS headers, so a browser cannot call it. Use the library on a backend, or run <code>ww serve</code> on your machine and call its <a class="link" href="/http-api/">local HTTP API</a>.',
  },
  {
    id: 'hosted',
    q: 'Can I run it as a hosted service for other people?',
    a: 'Not as shipped. A hosted version would hold other people’s WW passwords and health data, which needs far more than this project provides.',
  },
  {
    id: 'break',
    q: 'Will it break?',
    a: 'Probably sometimes: the private API can change without notice. Issues and fixes are welcome.',
  },
  {
    id: 'medical',
    q: 'Is it medical advice?',
    a: 'No. It moves numbers between your WW account and your assistant. Decisions about food, weight and health belong with you and the people who treat you.',
  },
];

export const faqText = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

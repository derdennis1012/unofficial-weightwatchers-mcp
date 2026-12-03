# FAQ

## Is this official?

No. It is not affiliated with, endorsed by, or supported by WW International, Inc. or WeightWatchers.
The names are trademarks of their owners. No WW logo is used.

## Is it allowed?

There is no public API, so this project uses the private API behind the WW apps. Using it may violate
the WeightWatchers Terms of Service and could get your account restricted. It is your decision and
your risk. Do not use it on an account you cannot afford to lose, and do not use it for bulk or
commercial access.

## Where does my data go?

Requests go from your computer to WeightWatchers (`auth.weightwatchers.<region>`,
`cmx.weightwatchers.<region>`, `api.ww.com`) and nowhere else. There is no server operated by this
project and no telemetry. Tool results go to your AI client and from there to its model provider, as
with any tool: points, diary entries and weight appear in the conversation when you ask for them.
Use a client and provider you are comfortable sharing health data with. Not medical advice.

## Where is my password stored?

Nowhere by default. It is sent to WeightWatchers to sign in and not kept. If you want unattended
renewal, you choose: the system credential store (`ww login --save-password`), or `WW_PASSWORD` in the
environment for servers. It is never written to `auth.json`. See [SECURITY.md](../SECURITY.md).

## Why does it ask me to sign in again every few hours?

The WW session lasts a few hours. Without a stored password the client cannot renew it after that.
Use `--save-password` or `WW_EMAIL` and `WW_PASSWORD`.

## Why is there no ingredient matcher or Samsung Food bridge?

Guessing which WW entry fits an ingredient is a judgement the assistant makes better in conversation,
with `ww_search_food` showing candidates. You can run this server next to
[Unofficial Samsung Food MCP](https://github.com/derdennis1012/unofficial-samsung-food-mcp): the
assistant reads the recipe there and tracks here. The projects do not depend on each other.

## Does it work outside Germany?

Only region `de` (weightwatchers.de) is tested. Set `WW_REGION` for others; they are experimental.

## Does it work with a social login?

No. Sign-in needs an e-mail and password.

## Can it create recipes or foods?

Yes: `ww_create_my_recipe`, `ww_create_my_food` and `ww_create_my_meal` create them in your WW account, so WW computes the points. Deleting is soft (`isActive: false`; the object stays readable by ID). Not everything is covered, see the [roadmap](../ROADMAP.md); `ww_api_call` reaches any other endpoint, with no safety net.

## Can I run it as a hosted service for others?

Not as shipped. A hosted version would hold other people's WW passwords and health data, which
needs far more than this project provides. See the roadmap.

## Will it break?

Probably sometimes: the API can change without notice. Issues and fixes are welcome.

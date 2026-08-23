# Stage 1 — account checklist

This Tradie Quote Agent foundation is being added to the existing Trade Quote Bot repository. Keep its existing Telegram prototype intact while the production Quote Agent is built in gated stages.

| Account | Stage 1 action | Needed |
| --- | --- | --- |
| GitHub | This private repository is the source of truth. MFA and owner access required. | Now |
| Supabase | Create a project named `tradie-quote-agent` in an Australian-appropriate region. Do not add production tables yet. | Now |
| Netlify | Confirm this repository remains linked to its Netlify site; no frontend deploy is required at this stage. | Now |
| Xero Developer | Create a developer app record and a Xero Demo Company. Leave redirect URLs unset until integration. | Now |
| Resend | Create an account. Domain verification waits for the email stage. | Now |
| OpenAI Platform | Create/select a project and set a spend limit. Create no API key until AI interpretation is built. | Now |

## Security rules

- Enable MFA on GitHub, Supabase, Netlify and Xero.
- Keep owner access with the business owner; grant collaborators least privilege.
- Never commit or paste provider keys, Xero secrets, connection exports or customer data.
- `.env.example` contains variable names only.

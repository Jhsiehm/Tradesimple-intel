# Account email

Confirmation subject: **A note from TradeSimple — welcome inside**

Use `confirmation.html` as the Supabase Auth Confirm sign up email body. Keep `{{ .ConfirmationURL }}` intact; Supabase generates the secure link per recipient.

Production site URL: `https://tradesimple-intel.vercel.app`
Allowed redirect: `https://tradesimple-intel.vercel.app/sign-in`

A branded sender address requires a custom SMTP provider and a verified sending domain. The HTML and subject alone do not change the sender's address. No SMTP credentials or verified domain have been configured by this change.

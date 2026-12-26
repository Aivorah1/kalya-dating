# Google sign-in for KALYA

Email signup works independently. Both Login and Signup display Continue with Google only when the connected Supabase Auth service reports Google enabled.

1. Apply pending database migrations in order through [021_google_signup.sql](../database/migrations/021_google_signup.sql). A Google signup starts with no birth date. A profile cannot become eligible until an adult date is supplied. Existing email accounts retain their registered date.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), create a Web application OAuth client for KALYA. Configure the consent screen and test users if needed. Use the frontend origin, for example `http://localhost:3000`, as an authorized JavaScript origin.
3. Copy the callback URL from Authentication → Providers → Google in [Supabase](https://supabase.com/dashboard) into Google's authorized redirect URIs. It normally ends with `/auth/v1/callback`. Follow the [Supabase Google setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
4. Store the OAuth client ID and secret in the Supabase Google provider settings. Keep the secret out of browser variables, source control and chat. A Gemini API key cannot be used for OAuth.
5. In Supabase Authentication → URL Configuration, allow `http://localhost:3000/auth/google`, `http://localhost:3000/auth/verify` and `http://localhost:3000/auth/reset`. Add matching URLs on your deployed HTTPS origin. Enable Google after the database and redirects are ready.
6. Sign in with a new test Google account, complete both setup screens and sign out. Reopen Google sign-in in the same browser and verify that Discovery opens without setup. Check cancellation and ensure email login still works.

The isolated demo at 127.0.0.1 uses a separate local Supabase instance. It needs its own provider configuration and callback if real Google testing is desired there. Local automated OAuth tests use a simulated provider and a local Supabase session.

# PB Dash

PB Dash connects to Concept2 Logbook and shows workout totals, personal bests, progression charts, and an annual rowing review. The browser stores the workout copy and calculates records. Firebase handles guest and saved accounts, Concept2 credentials, and saved preferences.

- [Architecture](architecture/README.md)
- [Task history](TASK.md)
- [Pending work](PENDING.md)
- [UI archive](archive/README.md)

## Local setup

1. Install Node.js 22, then run `npm ci` and `npm --prefix functions ci`.
2. In the development project, `bolt-c2`, enable Firebase Authentication's anonymous, Google, and email/password providers. Leave automatic anonymous-account cleanup disabled. Make sure `localhost` and the Netlify dev hostname are authorised.
3. Put the Firebase **web configuration** and guest entry switch in `.env.local`.

   ```dotenv
   VITE_FIREBASE_API_KEY=your_firebase_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=bolt-c2
   VITE_FIREBASE_STORAGE_BUCKET=your_storage_bucket
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   VITE_GUEST_ENTRY_ENABLED=true
   ```

4. Set `CONCEPT2_CLIENT_ID` and `CONCEPT2_CLIENT_SECRET` in the development Firebase project's Secret Manager. Functions use the Concept2 development Logbook outside `pb-dash` production. Register the exact callback URLs for the relevant Concept2 client.

   | Environment | Callback |
   | --- | --- |
   | Local Vite | `http://localhost:5173/auth/callback` |
   | Netlify dev | `https://dev--pb-dash.netlify.app/auth/callback` |
   | Production | `https://pbdash.pressthe8.com/auth/callback` |

5. Run `npm run dev` and open `http://localhost:5173/`. The port must match the registered OAuth callback.

## Development validation and rollout

- Set `GUEST_ENTRY_ENABLED=true` in the Functions environment for `bolt-c2` using `functions/.env.bolt-c2`. Both the Functions switch and `VITE_GUEST_ENTRY_ENABLED` default to off. During a pause, leave the guest provider enabled so prior guests can return.
- Keep the shared Firestore `pr_types` collection. It provides the PB event definitions and is required even for a fresh project. When resetting user data, preserve this collection and all project configuration and secrets.
- Deploy the Functions and rules to **development** before enabling the matching frontend. Confirm the obsolete workout-write and PB image upload callables are retired at cutover. Deploying the new frontend over the old Functions, or using a stale frontend after those endpoints are removed, can break sync.
- On the dev PB Dash UI, connect a dummy user from the **Concept2 development Logbook**. Check that the first import completes, the dashboard and review populate, and **Data & privacy** explains where workouts and credentials are kept. Refresh after adding or editing a workout and use **Sync edits and deletions** to verify a removed PB. Try a reload, a second tab, and **Clear workout data on this device**. Compare desktop and mobile.
- Save a guest via Google and via email in separate sessions. Confirm the UID and Concept2 connection are preserved, and that signing in on another device restores settings and imports workouts there. Try a credential already attached to another account. Confirm a guest import creates no Firestore workout or PB documents and a PNG download creates no Storage object.
- Review the development test results before any production deployment or data reset. Production Firebase is `pb-dash`, distinct from `bolt-c2`. A reset should target only the old user accounts, user records, credentials and PB images. Leave the shared PB catalogue in place.

## Checks

```sh
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
npm --prefix functions run build
npm --prefix functions test
```

Run the guest smoke test against local emulators and a simulated Concept2 API after building the Functions.

```sh
firebase emulators:exec --only auth,firestore --project demo-pb-dash "node functions/test/guestEmulator.cjs"
```

Use development credentials only for the development Logbook. Keep OAuth client secrets out of the Vite environment.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For support, please open an issue in the GitHub repository or contact the development team.

## Acknowledgments

- **Concept2** for providing the excellent Logbook API
- **Firebase** for reliable backend services
- **Tailwind CSS** for beautiful, responsive styling
- **React** and **TypeScript** for the robust frontend framework

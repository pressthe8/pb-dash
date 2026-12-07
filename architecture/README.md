# PB Dash architecture

PB Dash is a React and Vite app. Concept2 Logbook holds the original workouts. Firebase Auth provides the browser session, and Cloud Functions handle OAuth and fetch results from Concept2. IndexedDB stores the verified athlete's workout snapshot on the device.

## Frontend

| Route | Responsibility |
| --- | --- |
| `/` | Welcome and Concept2 connection, with existing account sign-in as a secondary action |
| `/login` | Google and email sign-in and password reset |
| `/auth/callback` | Completes Concept2 authorisation and starts the initial import |
| `/dashboard` | Workout totals, training radar, personal bests, and progression |
| `/profile` | Sync, preferences, account linking, PNG downloads, and data controls |
| `/review/2026` | RowErg review built from the same committed workout snapshot |

Clicking **Connect Concept2** creates a Firebase anonymous user if the browser has no restored session. **Save my account** links Google or email to the same UID. This preserves the connection and saves training preferences to Firestore. A new device downloads its own workout history. If the credential belongs to a different UID, signing in opens that account without merging.

## Workout data

1. Cloud Functions verify the UID-bound OAuth attempt, exchange the code, and verify the Concept2 user ID before saving credentials.
2. The app reads bounded pages through the Functions. They verify the connection, strip unused fields, and return the workouts without persisting them. The first page contains a versioned PB catalogue from the shared `pr_types` templates.
3. The browser commits a complete snapshot and sync cursor in one IndexedDB transaction. The UID and verified Concept2 ID scope the data, and a revision check detects competing commits. Tabs are notified of successful updates, clears and connection changes. If IndexedDB is unavailable, the active session uses memory.
4. Updates use an overlapping cursor and replace results by ID. Full reconciliation only removes missing workouts after Concept2 confirms the individual result is gone. A failed import leaves the last complete snapshot visible.
5. Dashboard, Profile and Review read the same snapshot. PBs are calculated with the existing workout eligibility and ranking rules. PB image generation and PNG downloads run in the browser.

## Data retained server-side

| Path | Purpose |
| --- | --- |
| `user_tokens/user_{uid}` | Concept2 credentials, verified owner, refresh coordination, and guest expiry |
| `concept2_oauth_states/{uid}` | Short-lived pending OAuth attempt |
| `guest_access/{uid}` | Allows a previously started guest to reconnect while new entry is paused |
| `users/{uid}` | Saved-account training preferences |
| `pr_types/{id}` | Shared PB event catalogue |
| `account_deletions/{uid}` | Blocks stale sessions from writing after deletion |

Existing public image URLs are served by Storage until removed during the reset or account deletion. The app has no image upload endpoint. Refreshing credentials and intermediating Concept2 reads still involve the server. User workout and PB documents from the previous implementation are outside the new app's data path.

## Operations

Guest connection credentials expire after 90 inactive days. Keep Firebase's automatic anonymous-account deletion disabled so the app can handle reconnection and clean up its own credentials. The scheduled Function also removes expired OAuth attempts. Configure Firestore TTL on `account_deletions.expireAt` if it is not already enabled.

Cloud Logging records guest-flow event names for aggregate counts of OAuth failures, connections, reconnects, initial imports, and credential collisions. These events carry no workout payloads, account IDs, credentials, or callback parameters.

See [development and rollout instructions](../README.md). Use the development Firebase project and the development Concept2 Logbook for end-to-end testing.

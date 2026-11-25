# Firebase setup: authentication, approvals, and Super Admin

The browser app uses the existing Firebase project configured in `firebaseConfig.js`. This repository now includes Firestore rules and second-generation callable Functions source; none of these are deployed by a local build.

## Before enabling the workflow

1. In Firebase Console, confirm the intended project is `rescuelink-fbb3a` and that the existing Firestore database and Authentication tenant are the correct production/dev targets.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create the Firestore database if it does not exist, and back up existing data before deploying `firestore.rules`. The rules expect `users/{authUid}`, `hospitals/{hospitalId}`, `emergencyCases/{caseId}`, and `activityLogs/{logId}`. Existing records need a reviewed migration to these fields and exact role values (`superadmin`, `healthpartner`, `paramedic`); do not blindly copy demo records.
4. Install and deploy the trusted functions from `functions/` using the Firebase CLI and a project-owner/deployer identity with Cloud Functions, Cloud Build, Artifact Registry, and service-account permissions. Functions use the runtime Admin SDK identity; no service account key belongs in Vite variables or source control.
5. Deploy the Firestore rules after validating them against the real collection schema. Existing Health Partner operations can update only `available_beds`, `services`, and `ambulances` on their associated hospital record. Paramedic dispatch can access emergency cases only when the trusted user profile is approved. Pending, rejected, suspended, and deleted profiles do not receive operational access.

Example deployment after installing/configuring Firebase CLI and selecting the confirmed project:

```sh
firebase use <confirmed-project-id>
cd functions && npm install && npm run build && cd ..
firebase deploy --only functions,firestore:rules
```

## One-time Super Admin setup

The request mentions `admin@rescueling.health`, while earlier project material used a different spelling. That address is intentionally **not provisioned** until the project owner confirms it. After confirmation, the owner should create the account in Firebase Console → Authentication → Users, set a strong password through Firebase's secure account flow, then create `users/{Firebase Auth UID}` in Firestore through the Firebase Console or another trusted Admin SDK session with at least:

```json
{
  "full_name": "<confirmed administrator name>",
  "email": "<confirmed administrator email>",
  "phone": "<administrator phone>",
  "role": "superadmin",
  "status": "approved",
  "registration_date": "<ISO-8601 timestamp>",
  "last_login": null,
  "avatar_color": "#5260D8"
}
```

Use the Firebase Auth UID as the document ID. Do not use public sign-up, do not put the password in this document, and do not grant `superadmin` from the browser. Firestore client writes to `users` and `activityLogs` are denied; trusted Functions carry out approvals, role changes, partner association, account suspension/deletion, and authoritative audit writes.

## Partner administration

Applicants may request access to an active hospital from the server-provided minimal directory. A Super Admin confirms the same requested partner during approval. Adding a new hospital requires selecting an already approved `healthpartner` user who is not associated with another partner; the backend binds both records atomically. To create the first approved Health Partner account, an existing Super Admin must approve that user's application against a valid existing partner before creating/assigning a new one.

## Terminology to confirm

The current paramedic registration form calls the field **Professional registration number** and shows a `KMPDC/PR/...` example. The request asks for a **KMPDU identifier**. This implementation preserves the current label, field key, and example until the owner confirms the intended identifier and spelling.

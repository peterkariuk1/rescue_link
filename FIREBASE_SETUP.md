# Firebase setup: authentication, approvals, and Super Admin

This application uses the existing Firebase Web SDK and Firestore database. It does not use Cloud Functions or require a Firebase plan upgrade. Email/Password sign-in is already enabled in the project.

## Firestore prerequisites

1. Confirm that the existing Firebase project and Firestore database are the intended environments. Back up current data before deploying rules.
2. Review/migrate user documents to `users/{Firebase Auth UID}` with the exact role values `superadmin`, `healthpartner`, or `paramedic`; statuses are `pending`, `approved`, `rejected`, and `suspended`. New registrations store a `P#` plus six-digit `professional_registration`, an E.164 `phone`, and matching `phone_country_code` and `phone_national_number` fields.
3. Populate `partnerDirectory/{hospitalId}` with only the public `name`, `location`, and `status` (`active` or `suspended`) fields for each partner. The registration screen reads this limited directory; it must not expose complete hospital operations data publicly.
4. Ensure partner operational records use `hospitals/{hospitalId}`, emergency cases use `emergencyCases/{caseId}`, audit events use `activityLogs/{logId}`, and invitations use `partnerInvitations/{encodeURIComponent(lowercaseEmail)}`. Existing records need a reviewed migration; do not copy demo records as trusted accounts.
5. Install the Firebase CLI as a separate developer tool (it is not an app dependency), then deploy only Firestore rules after checking the current operational schema. From the project root, select the confirmed Firebase project and run:

```sh
firebase use <confirmed-project-id>
firebase deploy --only firestore:rules
```

The application writes through the Firebase client SDK. Rules allow applicants to create only their own pending profile, allow users to update only their server-timestamped `last_login`, and authorize Super Admin changes against the trusted profile. Pending, rejected, suspended, and deleted users cannot read protected operational data. An approved Health Partner profile must have `hospital_id` matching an active `hospitals/{hospitalId}` record whose `admin_id` is that user's Firebase UID. Existing approved Health Partner records should be checked for this matching pair; the app reports missing or invalid associations instead of guessing from form state. Health Partner pages remain on their existing data source in this change. The initial role is never granted by public registration.

## One-time Super Admin setup

The requested address is `admin@rescueling.health`, but its exact spelling still needs owner confirmation. No account has been provisioned and no email is hard-coded in the app. After confirming the address, create the account in Firebase Console → Authentication → Users, then create `users/{Firebase Auth UID}` in the Firebase Console with at least:

```json
{
  "full_name": "<confirmed administrator name>",
  "email": "<confirmed administrator email>",
  "phone": "<administrator phone>",
  "role": "superadmin",
  "status": "approved",
  "registration_date": "<Firestore timestamp>",
  "last_login": null,
  "avatar_color": "#5260D8"
}
```

The Firebase Auth UID must be the document ID. Do not store the password in Firestore or source control. Public registration cannot assign `superadmin`; client writes cannot modify role, approval state, or partner association.

## Partner invitations and account deletion

Creating a partner with an invited administrator writes a Firestore invitation for that email. The person then creates their own Firebase Auth account with email/password, chooses Health Partner, selects that partner, and waits for Super Admin approval. No password or reset link is generated in the browser. Security Rules and a Firestore batch enforce the final single-administrator association.

The Firebase client SDK cannot delete another person's Firebase Authentication account. User Management therefore revokes platform access by marking the trusted profile deleted/suspended, disconnecting partner access, and retaining the profile and audit history. Firestore rules and the live auth profile listener block further app access. The Auth identity remains in Firebase Authentication until the account owner or a trusted project-side process removes it.

## Local rules verification

`npm run test:rules` runs Firestore Security Rules tests against the isolated `demo-rescue-link-rules` emulator project; it never targets production. The Firebase CLI must be installed separately, and a Java runtime is required by the Firestore Emulator. The test suite covers unauthenticated, pending, suspended, Health Partner scope, paramedic access, Super Admin reads, and client write restrictions.

## Registration input format

Both paramedic and Health Partner registration require a KMPDC licensing number in the format `P#123456`. The six digits are stored in the trusted profile as the single `professional_registration` value. Phone numbers are stored in canonical international format plus separate country-code and national-number fields; the Firestore rules require those fields to reconstruct the same canonical value.

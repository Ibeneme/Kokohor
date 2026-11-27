# Kokohor app — change notes

Pair with the matching server build (`full-server-kokohor`), which adds the
`activity` / `group_call` feed types and group call logs.

## Family Chat
- **Module tray** at the top of the chat (same modules as the family page:
  Resolutions, Key Dates, Tree, History, Village, Traditions, Language, Polls,
  Donations, Safety Net, News, Tasks, Reports) — each opens its page.
- **Activity cards** (`src/components/feed/ActivityCard.tsx`): donations,
  contributions, safety nets and every FamilyContent item (resolutions,
  traditions, history, key dates, ...) now appear in the chat timeline and open
  their source page. Private items show only to their creator; Safety Net cards
  show to the creator when sealed and to assigned members when the vault opens.
- **Group call log entries** (`GroupCallCard.tsx`) in the timeline, with a
  call-back button; missed calls are shown as missed per viewer.
- New filter chips: Activity, Calls.
- Module list + routes now live in one place: `src/utils/familyModules.tsx`
  (used by the family page and the chat tray).

## Calls
- Inbox → Calls lists group calls and missed group calls alongside 1-1 calls
  (tap = open the family chat, phone icon = call the family again).
- Missed group call notifications (new `GROUP_CALL_MISSED` type) open the
  family chat.

## Key Dates, Content Management, Content Form
- Key Dates: any member can add (edit = creator, delete = creator or family
  owner), working loading state, visibility "Whole family" / "Only me" (matches
  the server), iOS picker "Done", delete, pull-to-refresh, refetch on focus,
  only Key Date items shown.
- Content Management: list no longer shows another module's items; edit only
  for the creator, delete for creator or family owner (server allows owners to
  moderate); tap an entry to view it; resolution status pill.
- Content Form: per-type fields mapped to real metadata keys (Patriarch, King,
  Family Tree, Language Lesson, Village Tradition, My Village, History,
  Resolution...), validation, removing existing photos on edit now persists,
  view mode only shows relevant fields.

## Navigation
- Native slide transitions with swipe-back, fade for tabs/auth, call screens
  slide up; themed screen background removes the white flash in dark themes.
- "Chat" shortcut on the family page.
- Fixed broken fallback routes in the Safety Net passcode screen.

## Themes & typography
- Three themes: **Light, Dark, Dark Blue** (+ follow system), chosen in
  Profile → Appearance. Tokens in `src/theme/tokens.ts`.
- Screens now build their styles from the active theme
  (`makeThemedStyles` / `makeThemedPalette` in `src/theme/themed.ts`).
  Intentionally fixed colors remain only for brand/identity accents, white text
  on coloured buttons, and the always-dark call UI (call screens, call banner).
- `AppText` now defaults to the theme text colour (it was hardcoded near-black).
- Every `TextInput` now uses Bricolage Grotesque via `src/ui/TextInput.tsx`
  (same API; picks the matching weight from `fontWeight`).

## Removed (unreferenced)
`app/modal.tsx`, `app/(routers)/calls/CallScreen.tsx`,
`app/(routers)/family/content-management.tsx` (old duplicate),
`family-feature.tsx`, `restrictions.tsx` (imported a non-existent action),
`suggestions.tsx`, `src/components/IncomingCallModal.tsx`,
`src/ui/collapsible.tsx`, `src/ui/icon-symbol(.ios).tsx`,
`src/utils/getExpoPushTokenAsync.ts`, `src/utils/registerForPushNotifications.ts`.

## Small fixes found on the way
- `aiSlice` was missing `setLimitReached` (used by SanctuaryAI).
- Missing `noUsersText` style in Safety Net details; duplicate style key in
  EditFamily.

---

# Round 2

> Needs a **new native build** (EAS), not just an OTA update: app.json gained
> deep-link domains, a foreground-service plugin and a bundled ringtone.

## Unread badges
- Each family in the Families list shows its unread count (from the server's
  `GET /feed/unread-counts`), and the **Families tab** shows the total.
- Opening a family chat marks it read (`POST /feed/family/:id/read`); new
  items arriving live increase the count unless you're in that chat.
- Feed socket rooms are now shared/ref-counted across screens and rejoined on
  reconnect (socket.io v4 never fired the old `reconnect` listener).

## Themes
- **Light** (#FFFFFF / #F4F4F4), **Dim** (the previous slate dark theme),
  **Dark** (#000000 / #121212, no blue tint), plus System. Dark Blue removed —
  anyone on it moves to Dark.
- The picker is now a bottom-sheet modal (Profile → Appearance).

## Family photo
- Owners set/replace/remove it in Family Settings; shown in the Families
  list, family page, family chat header, banners and the block list.

## Notification taps
- Notifications (list, push, banner) open the family chat and scroll to and
  highlight the related item. Invites/join requests still open the family
  page because the user isn't a member yet.

## Home (X-style)
- Avatar column, name · family · time, text, media grid, reply / repost /
  like (heart; long-press for other reactions) / share, inline reply thread.
- Tapping a post opens `app/post/[id].tsx` (full replies + reply box).

## Share links & deep links
- Share creates `https://kokokorcircle.com/post/<id>`. Android App Links
  (`autoVerify`) and iOS Universal Links (`applinks:kokokorcircle.com`) open
  it in the app; `kokohor://post/<id>` works too. Family-only posts show a
  "members only" screen to non-members.

## Push & in-app banners
- Android pushes were being dropped: the server sent on channel
  `chat_messages_v2` / `kokohor_general`, which the app never created.
  All channels the server uses are now created (`src/services/pushSetup.ts`).
- The push token is re-registered on every launch/resume (was login-only).
- Foreground notifications show an in-app top banner (tap to open, swipe up
  to dismiss); live family chat messages show one too.
- Cold-start notification taps are routed.
- 4xx API responses log as warnings instead of the red error overlay.

## Block & snooze
- ⋮ menu in a family chat, a 1-1 chat and on each member: snooze 1h / 8h /
  24h / 1 week, or block. Profile → "Blocked & snoozed" to undo.
- Blocked people's posts are hidden; blocked families are hidden from Home and
  their badges; 1-1 messages/calls to or from a blocked user are refused.

## Calls (Android)
- Group calls now ask for the microphone at runtime (Android needs it before
  `getUserMedia`), show a clear message if denied, ring with a ringtone and
  time out after 45s, restart ICE on network changes, and re-join after a
  socket reconnect.
- Group calls reuse the app's main socket (a second connection used to flip
  users "offline" for 1-1 calls).
- 1-1 and group calls run an Android foreground service (microphone type) so
  audio keeps working with the screen off / app in background.
- Group call invites arrive as a visible push when the app is closed; tapping
  it opens the call.

---

# Round 3

- **Ringers:** incoming calls (1-1 and group) play the device ringtone with
  vibration. Outgoing calls play ringback. Both stop the moment a call is
  answered, declined, missed, cancelled or fails (`src/services/callSounds.ts`).
  They play through InCallManager's ringtone/call audio session, so they don't
  fight the call stream or the foreground service.
- **DM chats emoji-free:** server fallback texts ("Sent a photo/video/voice
  message") no longer carry emojis, and older messages are cleaned on display.
  Typed text is untouched.
- **Global voice-note player** (`src/contexts/VoicePlayerProvider.tsx`):
  playback continues across screens, with a top mini-player (progress,
  play/pause, dismiss). It stops on dismiss or completion, when a call rings
  or starts, and when you start recording. It won't start during a call. It's
  hidden inside the DM it was started from, which already has inline controls.
- **Home call bar** (`src/components/HomeCallWidget.tsx`, under 100px): the
  ongoing 1-1 or group call, with tap to return, mute and hang up.
- **Security:** the app sends its JWT in the socket handshake, and TURN
  credentials come from the server. See `SECURITY.md` in the server for the
  full audit and what is and isn't end-to-end encrypted.

## Android reliability pass (calls, push, keyboard)

- Keyboard: every input screen / sheet now avoids the soft keyboard on Android
  (edge-to-edge needs `behavior="height"`/`"padding"`, not `undefined`).
  New `src/ui/KeyboardAvoider.tsx` wraps modals and list screens with inputs.
- Incoming calls: socket never gives up reconnecting (was 10 attempts) and
  reconnects on network change / app resume; a call that arrived while the
  app was backgrounded rings in-app when the app is opened.
- Push: removed `@react-native-firebase/messaging` (unused in JS) — its FCM
  service took every push away from expo-notifications on Android.
  `app.config.js` + `.easignore` deliver google-services.json to EAS.
- TURN: ICE servers are only cached when a TURN server is present; refreshed
  on ICE restart. Server supports own TURN via TURN_URLS / TURN_USERNAME /
  TURN_CREDENTIAL.
- Media: <RTCView> only renders streams with a live video track; remote video
  never mirrored; ICE candidates queued until the peer connection and remote
  description exist; all tracks stopped and released on hang-up.
- Android 14+: permissions requested before the foreground service; service
  types microphone|camera.
- Reconnects: ICE restart on disconnected/failed (call ends only after 30s
  without recovery); socket rejoin of the call room after reconnect with
  server-side 20s grace; ghost calls cleared via rejoin / call-alive acks.

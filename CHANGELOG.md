# Changelog

What changed in each version of plexamp-web, newest first. The version
you're running is shown in **Settings › About**.

## 0.41.12 - 2026-12-10

### Fixed

- **Smart crossfade let every downloaded song play out.** In the Android
  app, with your server out of reach, the player had nothing to tell how a
  downloaded song ends, so each one played to its very end before the next
  started, however quietly it finished (and loudness levelling had nothing
  to go by either). A loudness lookup that failed at home, as a connection
  dropped for a moment, left that song the same for a while. Now the
  loudness analysis of the tracks on the phone is kept on it too (read from
  your server on a network downloads may use), and a lookup that fails is
  tried again 10 seconds later.

### Changed

- **Smart crossfade follows how each song ends.** The next track fades in
  from where a song gets quiet enough (**Settings › Playback › Quiet
  endings** sets how quiet), up to 30 seconds before its end (was 15), and
  the fade lasts until the song's music ends: long for a slow fade-out,
  short for a last chord dying away. A song that's loud to its end still
  plays out with no fade, the next starting straight after, and so does one
  that never gets quiet enough. **Crossfade length** is now for **Always**
  only, and shows only with it.

## 0.41.11 - 2026-12-03

### Fixed

- **A blank page when the player's files don't all arrive as it opens.** In
  a browser, a connection that drops, or a phone moving between Wi-Fi and
  mobile data just as the player opens, could leave the page empty (or all
  unstyled) till it was reloaded, which a player added to the home screen
  has no button for. Now it opens again by itself once it can reach the
  player, and where that doesn't work either, it says so, with **Try
  again**. The Android app has the player's files on the phone, so there it
  could only happen with a file the app hadn't saved.

## 0.41.10 - 2026-12-03

### Fixed

- **Out of the house, your server's back a few seconds sooner.** Once
  you'd left home, finding another way to your server waited up to 6
  seconds for its address on your home network, which can't answer from
  anywhere else, even after a way over the internet (or through this
  player) had. Now, while plex.tv says you're away from home, that address
  gets a moment (1.5 seconds) more; at home it's still waited for. And a
  way that won't answer no longer holds up the best one once that has:
  back home, the app moves to your server's home address as soon as it
  answers.
- **Test connection blamed your server when the phone was offline.** In
  the Android app, **Settings › Connection** said Plexamp-web answers but
  your server didn't answer through it, even with no connection at all:
  the app keeps Plexamp-web's own files on the phone, and one of those was
  what answered. Now it says you're offline, and when Plexamp-web itself
  doesn't answer (from mobile data, say), it says that. And a test that
  can't try the routes no longer shows the last test's as if they were
  its own.

## 0.41.9 - 2026-12-03

### Fixed

- **Pages don't go blank any more while your server can't be reached.** A
  phone that's left your Wi-Fi isn't told your server is out of reach: its
  requests just aren't answered, and a page that waited for them stayed
  blank for up to 20 seconds. Now a page that's waiting shows it's loading,
  with the way back, and says at once when your server's known to be out of
  reach (it loads by itself once it's back). In the Android app, Home shows
  what's downloaded first (**On this phone**) while your server can't be
  reached or is slow to answer, and Playlists and a downloaded playlist
  open from the phone if your server hasn't answered within 3 seconds.
- **Covers no longer go grey without a connection.** In the Android app a
  downloaded track's cover, and a downloaded playlist's picture (its first
  album's cover), come from the phone: in lists, the mini player, Now
  Playing, the lock screen and the artwork background. A cover still coming
  from a slow server is taken from the phone after a few seconds, and one
  the phone hasn't got shows its icon until your server's back.
- **The "Can't reach" banner no longer covers the top of the page**, the
  back button included: the page moves down while it shows.
- **Your server is checked again as soon as your phone changes network**
  (leaving your Wi-Fi for mobile data, say), as the app's way to it may not
  work from there, rather than once something has waited for it in vain.
  A check that was under way on the old network no longer says your server
  can't be reached, and while it can't be, what's asked of it is given up
  on after 8 seconds rather than 20.

## 0.41.8 - 2026-12-03

### Fixed

- **The word "null" on screen in the Android app.** **Settings › About**
  showed "null" beside **Check for updates** when there was no newer app,
  and **Settings › Downloads** showed "nullnull" above what downloads use
  when the phone couldn't say how much space it has. Now only the button,
  and only what downloads use, are shown.

## 0.41.7 - 2026-12-03

### Fixed

- **A track waiting for the connection didn't play from the phone in the
  Android app.** One that was paused while it waited went on waiting for
  your server even once the app said it was downloaded, and pressing play
  only asked the server again. One whose stream kept dropping, with
  **Play downloads** on **Only offline**, waited the same way once the
  server stopped answering, then was skipped for the next downloaded track.
  Now either plays from the phone at once, from where it was.
- **A download that won't play, with your server out of reach, now says
  the connection's gone.** It was skipped, saying so, but the banner
  didn't show, and a next track that isn't on the phone then waited 8
  seconds before the player moved on to one that is.

## 0.41.5 - 2026-12-02

### Fixed

- **Songs that end with a bang aren't faded any more.** Smart crossfade
  faded into the next track over the last 5 seconds of every song that
  didn't go quiet first, so a rock song's big finish was faded down under
  the start of the next one. Now a song that's loud right to its last
  second plays out in full, and the next one starts straight after, at
  full volume (any silence in between is still skipped). Songs that fade
  out still crossfade, and a last chord left ringing is faded only as it
  dies away, not over the chord itself. A track whose ending can't be
  known (your server hasn't analysed its loudness, or the Android app is
  offline) plays out the same way rather than being faded blind.
  **Always** still fades every track.

## 0.41.4 - 2026-12-02

### Fixed

- **Downloads used mobile data in the Android app.** A track played just as
  the app opened (by a car's Bluetooth, say) could come from your server
  before the player had heard from the app what's on the phone, and the
  next track with it, each streamed to the end over mobile data (where a
  weak signal can make it stutter, too). Now the player waits a moment for
  the app and plays them from the phone. A track that's already
  coming from the server carries on from the phone, from where it was, as
  soon as it's known to be there (or **Play downloads** is set to
  **Always**), and nothing's loaded ahead from the server till then.
- **Downloaded tracks stopped a few seconds in, and the Android app
  deleted them.** A download that stopped playing from the phone (as the
  next track did, a few seconds in, with the app before 0.3.2) was reported
  as broken, and the app deleted it; offline, nothing played till you
  pressed Next. Now the player loads it from the phone again, from where it
  got to. Only if it still won't play does it come from the server this
  time, and the app (from 0.3.2) checks the file, downloading it again only
  if it's damaged: it's never deleted for this. An older app isn't told.
- **Silence offline.** With no connection, a track that can't play from
  the phone (one that isn't downloaded, say) waited in silence for the
  connection till you pressed Next. Now the next track that's on the phone
  plays, and the player says why.
- **A download that once wouldn't play** (a damaged file, say) played from
  the server for as long as the app stayed open, even after it was
  downloaded again. Now it plays from the phone again once it's back.

## 0.41.3 - 2026-11-27

### Fixed

- **Home stays still while Plex scans your library.** It reloaded every
  few seconds through a scan: sections flashed grey, went, and came back.
  Now what's on Home stays on screen while it's brought up to date, and
  only what's changed changes: albums the scan finds come in where they
  go, once a minute while it scans and as soon as it's done. A section
  the server's too busy to answer for mid-scan keeps what it had. The
  "Scanning" line under the heading stays put through Plex's steps (no
  more flicking between "Scanning" and "Updating Metadata", or going off
  in between), and no longer moves the page when it comes and goes.
- **Going back to Home** after new music arrived shows it at once, as you
  left it, then brings it up to date in place, rather than loading it
  again.

## 0.41.2 - 2026-11-27

### Fixed

- **Switch user switches back to whoever signed in on the device**,
  without a PIN where they have none, as Plex's own apps do: switched from
  your account to someone else's, you couldn't get back to yours if you're
  the Plex Home's admin or own the server, unless you signed out and in
  again. From anyone switched to there, a managed user too: give yourself
  a PIN in Plex to stop that. Someone in the Home on their own device still
  can't get into the admin's or server owner's account without their PIN.
  A device that switched before this version needs one more sign-in first.

## 0.41.1 - 2026-11-27

### Changed

- **Downloads from another server stay on the phone**: in the Android app,
  switching servers keeps each server's downloads. Another server's are on
  Playlists and in Settings › Downloads under that server's name ("From
  Work"), and play from the phone wherever you are, as they were when you
  were last on it; they're kept up to date again once you're back on that
  server. Nothing about them goes to the server you're on now. Signing out,
  or switching to someone else, still removes them all (plexamp-web for
  Android 0.3.0 or later).

### Fixed

- **Downloads on mobile data, with Wi-Fi only**, say they're waiting for
  Wi-Fi, on the playlist's page and in Settings › Downloads, rather than
  "Downloading…". A playlist added then says it downloads on Wi-Fi.

## 0.41.0 - 2026-11-27

### Added

- **Settings › Server owner**: for your Plex server's owner, what's on for
  everyone who plays from it here: Missing tracks, checking AI suggestions
  on MusicBrainz, and the MusicBrainz features (with which kinds of missing
  albums are shown). Only the owner can change them, as plex.tv says. It
  takes the place of Settings › MusicBrainz, and of each person's own
  switches for these.
- **Add a Spotify playlist to one of yours**: From Spotify can add it to a
  playlist you have instead of making a new one, and only what isn't in it
  already goes on, at the end. For a playlist over 100 tracks, split it into
  playlists of 100 on Spotify and add each to the same one here: the app
  says so, and offers the one the last went into first.

### Changed

- **Missing tracks are the server owner's**, on or off for everyone (off to
  begin with). Friends' always go to the owner, who sees everyone's in
  Settings › Server owner › Missing tracks. Friends see their own in
  Settings › Missing tracks, to look at or export: only the owner takes any
  off.
- **From Spotify uses a playlist's link to begin with**, and Spotify's
  download of your data is off unless `SPOTIFY_FILE_IMPORT=true`.
  `SPOTIFY_LINK_IMPORT=false` turns the link off.
- **Upgrading**: what the owner had on for themselves (Show missing tracks,
  Check suggestions on MusicBrainz, the MusicBrainz features) is how they
  start for everyone.

## 0.40.4 - 2026-11-19

### Added

- **Check for updates, in the Android app**: Settings › About shows the
  app's version too, and **Check for updates** checks the player on your
  server (a new version opens straight away, or **Reload** is offered while
  music's playing) and the app on GitHub, with **Download app** for a newer
  one (plexamp-web for Android 0.2.4 or later).
- **Downloaded playlists are marked**: in the Android app, a playlist on the
  phone in full has a green download mark on its picture, on Playlists and
  Home, so you can see at a glance which ones play without a connection.

### Changed

- **Downloads show each playlist's own progress**: Settings › Downloads says
  which playlist is being checked for changes or downloaded, and that row
  shows how far it's got ("Downloading… 29 of 88 tracks", with a bar), while
  those still to come say they're waiting. No more one count for every
  playlist together.
- **Choosing a playlist to download** shows each one's picture.

## 0.40.3 - 2026-11-19

### Fixed

- **The Android app, swiped away and opened again**, is the device that
  plays, with what was playing paused where it stopped. It showed **Playing
  on Chrome on Android** and **Listen here** instead, following itself, for
  up to a minute.
- **Carrying on from a device that's gone quiet** (an app swiped away, a
  phone switched off): your other devices start from where it was last
  heard from, not up to a minute further on.

## 0.40.2 - 2026-11-19

### Added

- **Check downloads now**: in Settings › Downloads, tap **Up to date** to
  look for changes to your downloaded playlists right away (plexamp-web for
  Android 0.2.3 or later).

### Fixed

- **A smart playlist's count** is what's in it now, on Playlists, on its
  page and when choosing one to download. Plex's own count (and length) for
  a smart playlist can lag its rules, so a playlist of 75 tracks could say
  99.

## 0.40.1 - 2026-11-19

### Changed

- **The app's icon is in Plex's colours**: gold on charcoal, in the same
  shape as before.

### Fixed

- **The icon saved to a home screen** no longer has a see-through arc.

## 0.40.0 - 2026-11-18

### Added

- **Downloads, in the Android app**: playlists kept on the phone, to play
  with no connection or without using mobile data (plexamp-web for Android
  0.2.0 or later). A browser has none of it.
  - **Download** on a playlist's page. A message says it's started, with
    **See progress**. Once it's on the phone the line says **Downloaded**,
    and tapping it offers to remove it.
  - **Settings › Downloads**: the phone's free space ("10 GB of 128 GB
    available") and what downloads use; how they're getting on; **Download
    quality** (Original to begin with, or 320, 192 or 128 kbps), **Download
    on** (Wi-Fi only, or mobile data too) and **Play downloads** (Always, On
    mobile data, or Only offline); and the playlists on the phone, each with
    its size, to add or remove.
  - **A playlist too big for the phone** is refused, saying how much it
    needs and how much there is.
  - **Played from the phone** as Play downloads says, and always when your
    server can't be reached: a track that's downloaded then plays at once,
    rather than waiting for the connection. One that won't play from the
    phone plays from the server, and is downloaded again.
  - **Offline**, Playlists shows the ones on the phone, and each opens and
    plays as it was downloaded, with its covers.
  - **Signing out**, or switching user, removes them from the phone.

## 0.39.5 - 2026-11-18

### Fixed

- **Menus swipe down to close.** A menu that slides up from the bottom
  (Playback speed, Sleep timer, a track's menu and the rest) now follows
  your finger down and closes when swiped or flicked, choosing nothing.
  Let go part-way and it slides back. A long one that's scrolled scrolls
  back to its top first.

## 0.39.4 - 2026-11-13

### Fixed

- **Years and genres to fix no longer stops a few albums short.** An album
  whose title has no letters or numbers ("★", "÷", "[Untitled]"), or whose
  artist's name hasn't ("!!!"), has nothing to be matched by, so it's never
  looked up. It was still said to be being looked up, for good, so the
  check never finished. Now it's not matched, at once.
- **The spinner keeps turning** while the check counts, rather than
  starting its turn again each time the count goes up.

## 0.39.3 - 2026-11-13

### Fixed

- **Years and genres to fix no longer crawls on a mirror of your own.** An
  album or artist MusicBrainz has since merged into another is answered
  with a redirect to the one it is now. The player took that for
  MusicBrainz not answering, and held every lookup up for a minute each
  time. Now it asks your MusicBrainz for the one it is now, so those are
  found too. A redirect to another server is never followed.

### Changed

- **Debug mode logs each redirect followed**:
  `musicbrainz: /ws/2/release/… is now /ws/2/release/…: asked there`.

## 0.39.2 - 2026-11-12

### Fixed

- **Years and genres to fix: a MusicBrainz server that can't be reached
  doesn't count against the albums.** They wait, and are checked once it's
  back, rather than being listed as couldn't be checked; the page says it
  "can't be reached just now".
- **...the album count stays in view** while the page says your MusicBrainz
  server isn't answering.
- **No more "a client request body is buffered to a temporary file"** in
  the log: the page's requests to check albums are kept in memory.

### Changed

- **Debug mode says why each MusicBrainz lookup failed**: which lookup, and
  the reason (connection refused, dropped, no answer in time, busy). At
  start-up, it checks `MUSICBRAINZ_URL` answers, as it does Plex and Ollama.

## 0.39.1 - 2026-11-12

### Fixed

- **A tab pressed twice no longer leaves the app.** Pressed again before
  the first press had landed (more likely while the page was busy, as
  during Years and genres to fix), the browser stepped back twice as far,
  out of the app to whatever was open before it, which looked like the tab
  crashing. Now a second press of the same tab is the same press, and
  another tab, or Back, waits till the first has landed.
- **Years and genres to fix finishes, rather than slowing to an album a
  minute near the end.** An album your MusicBrainz server didn't answer
  for was asked about again and again, each time stopping every lookup for
  a minute, so the last few hundred took hours. Now each is tried 3 times,
  a while apart, while the rest carry on, then counted at the end as
  couldn't be checked; **Look again** tries them again.
- **...a server of your own has a minute to answer** in the background
  (15 seconds before), as a big album can take a busy mirror a while, and
  one slow answer, while it's answering others, is just that: it isn't
  taken as the server not answering.
- **...says "Checking years and genres" once it's looking albums up**,
  rather than "Catching up with what it already knows" to the end, and
  says when your MusicBrainz server isn't answering at all. In debug mode,
  the log names each request that wasn't answered in time.

### Changed

- **A liked track's thumb up is solid white** in Now Playing (a disliked
  track's thumb down too), as in track lists, rather than outlined on a
  lighter square.

## 0.39.0 - 2026-11-10

### Changed

- **Popular tracks play each song's original.** Where you have several
  copies of a song, it's the studio album's copy, else a single's, else a
  compilation's. Never a live, remix, demo or session copy, or one from an
  album of new recordings of the hits (an orchestral or acoustic
  re-recording, told by its tracks' lengths), unless that's the only copy.
  Of several, the earliest album's, in its best-sounding edition. Before,
  it was whichever copy Plex picked. Artist radio, the DJs and AI playlists
  use the same pick.
- **Your own MusicBrainz server is asked more at once while it keeps up**:
  4 to begin with, one more (8 at most) while it answers within a second,
  one fewer while answers take over 2 seconds, and half as many after one
  doesn't come. 20 a second at most (10 before). A slow answer no longer
  holds every lookup up for as long again; musicbrainz.org is asked as
  before. In debug mode, a line a minute says how MusicBrainz is answering.
- **The documentation is shorter, with examples.** The README has an example
  of the settings and a one-line table of them all; configuration.md has
  each in detail, with a Compose example and a settings file example; and
  docker-compose.yml and the Proxmox settings file say what each setting
  does in a line. features.md no longer says loudness levelling isn't built.

## 0.38.1 - 2026-11-06

### Changed

- **Years and genres to fix: a Fix all, Add all or Undo shows how it's
  going in its list's heading**: the count goes down (for Undo, up) as
  each album's done, with a spinner beside it, and the line at the top
  stays on the check through your library, rather than being taken over.
- **...Fix all and Add all appear once the check's done**: till then the
  lists grow as albums are checked, with a spinner beside how many each
  has, and the page says so. Each album's own button works meanwhile.
- **...says more plainly what it's doing**: "Checking years and genres
  on…" (it checks both at once), and, on a look another time, "Catching up
  with what it already knows…" while it goes through the albums it had
  done (answered at once), so it doesn't seem to start again. It says it
  keeps going while the app's open, and that, closed, it picks up from
  there next time (in this browser or another).

## 0.38.0 - 2026-11-06

### Changed

- **Years and genres to fix picks up where it left off**: the player keeps
  each album's answer for a month, so leaving the page, closing the app or
  coming back another day carries on from where it got to, rather than
  starting again (your albums are read from Plex again, and those it had
  done are answered at once). While the app's open it carries on whatever
  page you're on, and back on it, the list is as it was; **Look again**
  reads your library as it is now.
- **...is quicker**: on a MusicBrainz server of your own, the player asks
  it up to four things at once (one at a time before; still ten a second
  at most, and less often while it's slow to answer), and looks up several
  albums at once, each album's check by its tracks first in line (it waited
  behind up to 2,000 others). Everywhere, an album's genres come with its
  artist's release groups, rather than a request each, and the page asks
  about 1,000 albums at a time. With a made-up library on a
  server taking 0.3 seconds to answer, about three and a half times as
  many albums a minute; on musicbrainz.org it's still once a second, its
  rule.
- **...says how far it's got at each step**: reading your albums, then
  their artists, then checking them, from the first ones. Before, it said
  it had read your albums for minutes on end, while it read their artists
  and asked about every album once.
- **...and each album's title, and its artist's name, open their pages.**

### Fixed

- **A release group with many releases**, checked by an album's tracks on
  a server of your own, had only its first page of releases looked at
  where MusicBrainz sent fewer than were asked for (it sends no more than
  500 tracks' worth), as that was taken for the last page.

## 0.37.1 - 2026-11-05

### Changed

- **Debug mode writes down every stutter**: each time playback waits for
  data part-way through a track, however short (it was only from 0.3
  seconds, and a stutter can be a tenth of one), with how the track plays
  (from memory, or as it comes from the server), how much was buffered and
  what else was loading. At most 30 waits a minute are written, saying how
  many more there were. It also says how each track plays as it starts,
  how long a track read in full took, what Load ahead loads (how much, and
  how fast), and when the page was held up for half a second or more (a
  busy computer, say). [troubleshooting.md](docs/troubleshooting.md) says
  what these lines tell you about a stutter.

## 0.37.0 - 2026-11-04

A review of all of plexamp-web's code, for anything written carelessly and
anything that could let what's yours out: what it found that bears on
security and privacy is in [SECURITY.md](SECURITY.md#0370).

### Changed

- **Playlists from Spotify's download of your data are on** unless the
  container turns them off (`SPOTIFY_FILE_IMPORT=false`): they were off
  while the import was tried with real downloads from Spotify, and it has
  been. It reads the files in your browser and asks nothing of Spotify.
  The import from a link, which reads Spotify's pages, is still off unless
  it's turned on.
- **Spotify imports bring a remix over only as that very remix**: each
  track is matched to the same recording, as the titles say. "Song -
  Glasswork Remix" isn't "Song", nor "Song (Harbour Remix)", and a live
  take isn't the studio one, while what only says which cut it is (Radio
  Edit, Single Version, Original Mix, Extended Mix) doesn't count. A live
  take whose copy on a live album doesn't say it's live (as MusicBrainz's
  tags leave it out) is that copy, but only on an album Plex has as a live
  one. And a title is never a longer one's: "One" isn't "One Tree Hill".
  Playlist files are matched the same way.
- **Switch user offers the Plex Home's admin only with a PIN**, and the
  owner of the server the app is on too: without one, anyone in the Home
  could get into their account with a tap. They're listed, with what to
  do (give them a PIN in Plex, or sign in as them). Where it can't be told
  who owns the server (before one's chosen, or while plex.tv doesn't say),
  only managed users and those with a PIN are offered.
- **Enter a server address sends nothing of yours to an address until
  it's yours**: it's asked who it is with nothing of yours, then used only
  where plex.tv has it for one of your servers (a `plex.direct` name only
  as that very name), and only if that very server answers. Before, your
  Plex sign-in went to whatever was typed (a typo, or an address pasted
  from someone), often over plain http.
- **A collection's page loads a page at a time**, as a playlist's does: a
  smart collection of 10,000 tracks was one answer of megabytes, and
  10,000 rows on a phone.
- **Genres, Styles and Moods count a tag's albums as its row comes near
  the screen**, rather than every tag as the page opens (700 styles were
  700 requests a visit, and pushed everything else out of what the app
  keeps of the server's answers).
- **Home screen editor: Reset order is Reset Home screen**, as it brings
  back hidden sections and each section's period too.
- **A data file the container can't read is kept aside**, as
  `<name>.unreadable-<date>`, rather than written over at the next
  change, and the log says so. Each is written onto the disk whole before
  it takes the old one's place, so a power cut can't leave part of one.
- **A setting name the container doesn't know stops it**, saying what it's
  called and what you may have meant, where it's like one of the app's own
  (`SPOTIFY_FILE_IMPORTS`, say): it was left aside unseen. `PLEX_` and
  `OLLAMA_` names are only warned of, as a stack can give its containers
  one settings file.
- **The Docker image published is the very one tested**, for both
  platforms (the arm64 one started too, under emulation), and `stable` and
  `latest` never go back to an older build. hls.js is checked against a
  checksum kept in the repository, not only the registry's.
- **Proxmox VE: an update that doesn't start is put back** as it was, saying
  why (a setting the new version won't take, say); the installer and the
  app it installs are always the same commit; each install or update
  upgrades Debian's packages too, for their security fixes; and there's no
  falling back to `main`.
- **The Plex proxy keeps its connections to your server open** (where
  `PLEX_SERVER_URL` is an address, or a name in the container's hosts
  file), rather than opening one for each request.

### Fixed

- **Removing a track from a playlist or a collection**, on a row Plex gave
  no id of its own, could send the request for the whole list's entries:
  such rows have no Remove or Move now, and nothing is removed or moved but
  by its own id.
- **Signing in as someone else without signing out first** kept the last
  person's server, library (with their sign-in for it), queue, Missing
  tracks and settings: it does what signing out does now.
- **A page that isn't Plex's answer** (a Wi-Fi sign-in page, say) was
  taken for an empty one: a shared playlist's copy then looked deleted,
  which stopped the share for everyone. It's an error now, as the server
  being out of reach is.
- **Plays and ratings kept while the server was out of reach** were sent
  to whatever answered at its address once the browser was online again
  (another server, on another network): they wait for that very server.
  Live updates, Test connection and the app's own check of its connection
  took any server at the address for yours too.
- **A file the server refuses or no longer has** (401, 403, 404, 410) was
  taken for a dropped connection: loaded again and again, and never
  skipped. It's skipped now, saying why (with Sign in again, where Plex no
  longer takes your sign-in), where Plex itself answers so: a refusal from
  something in between (a proxy's sign-in page, a firewall) waits as a
  dropped connection does, and plays on once it's let through.
- **A paused track whose connection dropped** started playing as it was
  loaded again, and the track after one that wouldn't play started
  playing even where that one was loaded paused (at the end of the sleep
  timer's track, say). A pause or a seek made while a track was read in
  full was lost if the read had to be tried again.
- **While a track was read in full**, the one before stayed loaded: its
  clock showed, a seek moved it, pause and play played it, and its end
  skipped the track being read.
- **A next track that failed to load ahead** was loaded again four times
  a second (a new conversion each time, for a converted one): it waits ten
  seconds now.
- **AirPlay and Cast stopped after Plex restarted**: the temporary token
  they're given wasn't renewed. A track that fails now gets a new one.
- **Signing out, switching user or choosing another server** left this
  device playing in Plex's dashboard, and your other devices waited about
  50 seconds before letting it go: they're told at once.
- **Play Together sent your play counts, ratings and when you last played
  each track** to the session, with every track added: only what's needed
  to play it goes now.
- **Listen here** kept the other device's volume, rather than going back
  to this device's own.
- **Years and genres to fix drew its rows again every five seconds** while
  albums were looked up, losing the keyboard's place and where it was
  scrolled to.
- **Album and artist bios** were styled as Settings › About: centred, in a
  narrow column.
- **Artist pages** said nothing when Plex couldn't give their albums: they
  say so now, with Try again.
- **Screen readers** read the AI playlist's progress out every second, and
  each toast twice. Settings' choices work with the arrow keys, as radio
  buttons do, and password managers leave the sign-in token and the
  Ollama key alone.
- **The settings-sync switch** (Settings › Account) could show "on" while
  sync was off; **an Ollama's model list from before** (Settings › AI)
  could appear after its address had changed; **Play Together's Copy
  link** only ever showed the link on a page served over plain http.
- **A sheet** (the library switcher, a playlist's Picture) could open over
  the page you'd gone to meanwhile, and an Undo or a failed change rebuilt
  whichever page was on screen.
- **Removing a track from a long playlist**, or undoing that, left the next
  page of it one entry out, or one shown twice, and a track played from
  there started one off.
- **Artist radio** played nothing of an artist in another music library
  (with Search all music libraries on, say), and playlist and Favourites
  radio left their tracks out.
- **The access token for whichever server you were on** went to the
  container's service with the shared AI model's, MusicBrainz's and
  Spotify's requests, and on to the server it's set up for: only that
  server's own goes now, where it's the one in use. And Settings › Source
  no longer asks that server who it is with your Plex sign-in.
- **docker stop lost what the service hadn't written yet** (the last few
  seconds' changes, and up to five minutes of what the MusicBrainz features
  looked up): the image starts under tini, which tells the service to stop,
  and it writes everything first.
- **nginx's own errors could quote the requests they were about** (a
  device's name in one, say) in the container's log, outside debug mode:
  they're only logged in debug mode now, with tokens taken out. And the
  service is given nothing of the container's settings it doesn't need.
- **The container's service**:
  - plex.tv not answering was taken as "no access" where it checks an
    account can use a server (a device stopped seeing your others; shared
    playlists seemed gone): it says it can't tell (503) now.
  - Past 2,000 people signed in lately, nearly every request asked plex.tv
    again: 20,000 are kept, by last use, and each sign-in's servers are
    asked about once, however many server ids it asks about. Behind a
    reverse proxy (where everyone's one address), past about 450 people at
    once some were turned away every 15 minutes, as each sign-in checked
    again counted as a new one: one plex.tv took in the last day doesn't.
  - The shared AI model's busy count could keep someone who'd gone, for
    good; long-polls end when their page goes; Play Together's invites say
    when plex.tv didn't answer, rather than inviting no one; Missing
    tracks' changes take a fraction of the time they did; MusicBrainz's
    answers are read up to a limit, and its redirects never followed.

## 0.36.0 - 2026-11-03

### Changed

- **Years and genres to fix, with a MusicBrainz of your own, goes by each
  album's tracks**: an album that would be fixed is checked against
  MusicBrainz's releases of it, by its tracks' titles and lengths, and the
  first release with those very tracks is when it first came out. A
  re-recording, a remix package or another album of the same title isn't
  given an earlier year, and a single, a live album or a compilation can be
  found by its title alone, as its tracks say whether it's the one (a
  single or an EP with all its tracks, so one put out again with a new
  B-side isn't the first one; of two of a title with its tracks, a
  compilation and a later one with more, the one with more of them).
  Plex's MusicBrainz id for an album is looked up too, whether it's a
  release's or a release group's. Only with a server of your own: an album
  takes a few lookups there (more where it has several of its title), only
  ids are sent, never titles, and the answers are kept for a month. With
  musicbrainz.org, as before. An album's page (First released in…) and an
  artist's page (Original release years) go by the tracks too, asked about
  only where they'd show a year.
- **Artists to merge says what's wrong and what to do**: those Plex links
  to one artist on MusicBrainz (merge those in Plex), names of several
  artists in one (fix the tag), those it can't tell (not all linked), and
  different artists of one name (usually right: nothing to do, or Fix
  Match in Plex where one has the other's albums), each with who
  MusicBrainz says the artist Plex links is ("Nirvana (American grunge
  band)"), linked to MusicBrainz.

### Fixed

- **The first track of a new queue converted to 320 kbps** on some
  networks (an office's, say), saying the file didn't play, while the next
  tracks played as they are: a file that comes but doesn't play as it
  streams is now read in full and played from memory, as Load ahead plays
  the next tracks, in its own quality; and once one has, each track is
  read that way from the start on that connection (but a long mix, or one
  too big to keep, which plays as it streams first). Only a file that won't
  play from memory either is converted (a format this browser can't play),
  and one too big to read in full that doesn't play as it streams, saying
  so.
- **Playback stopping with the screen locked**, the play button pulsing: a
  track waiting for data was loaded again only once, after a wait a phone
  can hold back while its screen is off. Now it's loaded again as long as
  it waits, and straight away when the screen comes on, the browser lets
  the page go on, or the connection's back.
- **A MusicBrainz mirror whose search works taken for one whose search
  finds no one** (some don't answer a search for an id), so its albums
  couldn't be checked: fixed in 0.35.0, whose notes didn't say so.

## 0.35.0 - 2026-11-02

### Changed

- **Years and genres to fix only suggests the very album**: the release
  group Plex has it as (Plex's MusicBrainz id for the album, where that's
  one of its artist's release groups and the titles agree: looked for
  among those the player already has, so nothing more goes to
  MusicBrainz). Or else, for a studio album (more than six tracks, and a
  studio album to Plex too), by its exact title, with whatever the title
  says besides its name ("(Radio Edit) [The Cube Guys Remix]" and "(2021
  Version)" count; "(2004 Remaster)" and "(Deluxe Edition)" only say which
  edition). A single, an EP, a
  compilation or a live album is never matched by its title alone (their
  titles come out again and again: singles remixed and re-recorded,
  "Greatest Hits", "Live"), and a single or an EP whose tracks say they're
  remixes, edits or live when its title doesn't is left out, as its
  release group's first year is the original's. A first year after the one
  Plex has is never shown. The page says how many albums matched exactly.
  An album's page (First released in…) and an artist's page (Original
  release years) go by the same rules.
- **Artists to merge is for your information only**: it lists the artists
  Plex may have more than once, with what Plex itself says of them (how
  many albums each has, and whether Plex links them to the same artist on
  MusicBrainz, to different ones, listed apart, or hasn't linked them),
  and names of several artists in one ("Alphabeat;FORCE"), each opening
  the artist's page. Nothing is merged or changed, and nothing is looked
  up on MusicBrainz: merge them in Plex if they're one.
- **Shuffle says whether it's on** when you hover over it, as Repeat
  does.

### Fixed

- **Remix singles given the original's year**: Years and genres to fix
  suggested, say, 2002 for a 2019 remix single ("The Beat Goes On (Radio
  Edit) [The Cube Guys Remix]") or 2006 for a 2017 one whose only track is
  a remix, as a title was matched without what's in its brackets, and to
  singles of the same title; later years were shown too.
- **Nothing in the code is tied to any particular music**: the check of
  whether a MusicBrainz server's search works asked for one particular
  artist (by id); it now searches for anything at all of a kind
  MusicBrainz sorts everything into (artists who are people, albums). The
  AI playlist's instructions named an artist as an example, now a
  placeholder; and the words Artists to merge took as too common to go by
  (some of them names) went with its MusicBrainz evidence.

## 0.34.0 - 2026-10-31

### Changed

- **Switching user keeps your settings**: they're kept aside on the
  device for you (Streaming quality, the player's name, your own AI
  server and the rest, but for its key, which you enter again) and come
  back when you switch back, instead of being cleared. Whoever you switch
  to gets theirs, kept from the last time they switched away from this
  device, or the settings to begin with.
  None of yours goes to them; your queue still goes, as on signing out,
  and signing out takes everyone's kept settings off the device.
- **Every description is one short line**, across Settings and the rest
  of the app: what a setting does, without what its name already says.
- **Years and genres to fix finds albums by their artist's MusicBrainz id**
  where Plex has one (no search needed), and says how many MusicBrainz
  knows. The page is shorter, and its text runs the width of the page.

### Fixed

- **"0 are on MusicBrainz"**: a MusicBrainz server of your own whose search
  finds no one (its search indexes not built) had every album and artist
  found by name taken as not on MusicBrainz, and kept that way for a month.
  Now the player checks whether searching it finds anyone (Radiohead, by
  id) when a search comes back empty; while it doesn't, those are said to
  be unchecked, saying why, and nothing's kept as missing. Those kept as
  not on MusicBrainz before are asked about again. (The AI's suggestion
  check and Artists to merge say so too, rather than taking songs for made
  up or artists for one.)
- **Your own Ollama, when it blocks the site**: the app tells an Ollama
  that answers but doesn't allow the site (its OLLAMA_ORIGINS) apart from
  one that doesn't answer, and **How to allow this site** has the exact
  commands for Windows, Mac and Linux, with this site's address in them.

## 0.33.0 - 2026-10-30

### Changed

- **Artists to merge: the OK lists each merge on a line of its own**,
  what goes into what ("Glass Harbour ×2 → one Glass Harbour",
  "“Alphabeat;FORCE” → Alphabeat"), saying which MusicBrainz isn't sure
  of, so several chosen don't read as one big merge. The page's wording is
  shorter and plainer too.
- **Gentler on a MusicBrainz mirror of your own**, for every MusicBrainz
  feature: the player asks it one thing at a time, ten a second at most
  (before, as fast as it answered), and less often while it's slow to
  answer. One that says it's busy (a 429, a 503 with Retry-After, or a 503
  to anything but a search, as a rate limit in front of it gives) is asked
  nothing at all, by any feature, for as long as it says (a minute if it
  doesn't). The app asks the player 90 times a minute at most, and
  pages looking through your library 60, so what you're waiting on always
  has room (a shuffle's or a radio's live tracks and demos never wait: with
  no room, they go by their titles that time). When the player's busy, the
  app waits as it's told and carries on (Years and genres to fix said
  "429" and stopped).
- **Plainer settings**: every setting says what it does in a line or two,
  without the technical words (no "container", nor the player's settings'
  names): "Through this app" for the route through the player, and
  "Plexamp-web is set up to talk directly to …" for why.

## 0.32.0 - 2026-10-30

### Changed

- **A track whose connection keeps dropping is never converted for you**
  (Streaming quality is yours to change): it's loaded again as it is, from
  where it got to, at once the first time, then a while later each time
  it drops again (as the first time again, once it's played on a minute).
  The player says so, and suggests a lower Streaming quality, a tap away.
  Before (since 0.18.3), it was converted after the second drop, till
  Streaming quality changed. And a file the browser says it can't play is
  converted only if your server hands it over and it still doesn't play,
  loaded again as it is: one that didn't come (as browsers say of one that
  doesn't) is a drop. (One that came but couldn't be decoded is converted,
  as before; one your server keeps failing, half a minute or more, is skipped.)
- **Artists to merge, several at once**: those MusicBrainz plainly has as
  one artist are chosen to begin with, and one OK merges all you've chosen,
  one after another (those of one name first). The page then shows what's
  left as it is, without reading your library again (**Look again** does),
  and a name of several in one that was waiting for its artist's merge
  ("Alphabeat;FORCE", while Plex had two Alphabeats) is looked at straight
  away. Names are looked up several at a time on a MusicBrainz of your own.
- **Artists to merge: those left as they are are yours to choose too**,
  each saying why, album by album (how many albums each has, and how many
  MusicBrainz has as theirs), and the OK saying how many of those you've
  chosen MusicBrainz can't say are one artist, or has as different ones.
- **Titles as stores give them** ("Shadows - EP", "Heat - Single") match
  MusicBrainz's, for artists to merge and the other MusicBrainz features.

### Fixed

- **A name ending in a full stop** ("goddard.") no longer ends a sentence
  on the merge page with two.

## 0.31.0 - 2026-10-30

### New

- **When the connection drops** (a phone losing its signal, say), what's
  loaded already plays on (the track playing, and those **Load ahead** has
  in memory), and a track that can't load waits where it is for the
  connection, then plays from there once your server answers again: it's
  never skipped, nor converted instead, for want of the connection (before,
  up to three were skipped, then it stopped). Plays and ratings are kept on
  the device meanwhile and sent to Plex once it's back, so the tracks played
  count as they would have (and not twice: a report that may have got
  there, its answer lost, goes again only if Plex hasn't it a minute later),
  and a rating shows at once (but one of a track rated again since, in
  another app or on another device, stays as that one has it). One that
  can't get there while your server answers otherwise waits, longer each
  time, the rest going meanwhile, and is let go only once your server has
  plainly failed it five times. The banner says what's happening till then,
  asking again every half a minute (and for another way to your server). Your Plex
  server down or restarting behind the container (`PLEX_SERVER_URL`) counts
  as the connection gone too. What's kept is your account's, on that
  device: signing out clears it, and says so if any of it hasn't been sent.
- **Artists to merge** (a MusicBrainz feature, with
  `MUSICBRAINZ_ADVANCED`, for the server's owner: Settings › MusicBrainz ›
  Artists to merge): artists Plex has more than once, merged in Plex with
  your OK each time, by Plex's own merge (for everyone and every Plex app;
  the player can't undo it). Artists of the very same name, and those whose
  name is several artists' in one ("Alphabeat;FORCE", as files can be
  tagged), into the artist of the first of those names. Only on plain
  evidence, album by album, even where Plex has the same MusicBrainz id for
  them: albums of each that MusicBrainz has as that artist's (by their very
  titles and years: two, or one of a title few others have, not one word,
  "Live at …" or stock words such as "Greatest Hits"), and none as
  another's of the name; for a name of
  several in one, the library's artist of its first name is MusicBrainz's,
  plainly, and its albums are too, unless MusicBrainz knows only one artist
  of the name. What it has as different artists, can't tell apart, or has
  more artists of the name than are looked through, is left as it is,
  saying why. Only the names Plex has more than once are looked up on
  MusicBrainz.

### Changed

- **Offline mode's settings are `OFFLINE_PWD` and `OFFLINE_NETWORKS`**
  now (they were `OFFLINE_KEY` and `OFFLINE_FROM`), and the sign-in page
  says "offline password". The old names stop the container, saying what
  they're called now, so offline mode isn't off unseen after the update; on
  Proxmox VE, the update renames them in the settings, keeping their values.
- **A setting that would do nothing stops the container**, saying why, as
  a value that doesn't make sense does, so nothing you've set is off
  without you knowing: `OFFLINE_PWD` without `PLEX_SERVER_URL`,
  `OFFLINE_NETWORKS` (but `private`, the default) without `OFFLINE_PWD`,
  `MUSICBRAINZ_ADVANCED` without `MUSICBRAINZ_URL` (or with
  `MUSICBRAINZ=false`), and `OLLAMA_MODEL`,
  `OLLAMA_API_KEY` or `OLLAMA_AUTH=off` without `OLLAMA_URL`. Before, the
  log said so and the feature was off. Check your settings before updating.

### Fixed

- **"Can't reach your server" stayed** once the connection was back, till
  Try again: it goes once the server answers again.

## 0.30.0 - 2026-10-30

### New

- **Offline mode** (`OFFLINE_KEY`, with `PLEX_SERVER_URL`), for days
  without the internet. While plex.tv can't be reached, nobody can sign in
  with Plex: once it hasn't answered the player for 20 seconds, the
  sign-in page says so, and takes the player's offline key, a key of your
  own set on the container. Signed in with it, the player plays your
  library as your Plex server lets it in without signing in: as you, its
  owner, with your playlists, ratings and history, so give it only to
  those you'd let use your Plex account. Play Together, your devices,
  shared playlists, and the settings and Missing tracks that follow an
  account wait for a Plex sign-in. Once plex.tv has been answering again
  for two minutes, everyone signed in with the key is signed out, and the
  sign-in page says why. It needs your Plex server to let the player in
  without signing in (add the player's own address to Plex's "List of IP
  addresses and networks that are allowed without auth"), works only from
  your own networks unless `OFFLINE_FROM` says otherwise, and takes five
  tries a minute from an address, and none for the rest of the hour from
  an address that's sent 30 wrong ones, or (after 30 from anywhere) one
  wrong one, or (after 200) from anywhere the key hasn't signed in from in
  the last 14 days.
  The key's sessions never leave the player: their requests go to your
  server without them, as the player's own do. On Proxmox VE, an update
  keeps your settings file as it was, so add `OFFLINE_KEY` there with
  `plexamp-web-settings`. See docs/configuration.md.
- **Signed in already, you carry on while plex.tv isn't answering**, with
  the player let in: you, the server's owner, by a fingerprint of each of
  your sign-ins the container keeps in `/data` (a hash that can't be
  turned back into the sign-in); friends and those in your Plex Home as
  themselves, for as long as your Plex server knows them.
- **Friends through a Plex server that lets the player in without signing
  in**, as themselves: they were refused, as the server could take them for
  its owner. Before each of their requests, the player now asks the
  server, with their own sign-in, for what only its owner may see, and
  lets them through only if the server refuses them that, while it shows
  it, asked along with them, to a request it takes for its owner's: then
  it knows them as themselves, with their own playlists, ratings and
  plays. Asked every time, so someone the server stops knowing (a share
  taken away) is refused from their next request. Some servers take
  everyone from an address on that list for their owner, whoever's signed
  in: there only you get through, as before, and the log says so.
- **Artists of the same name** (a MusicBrainz feature, with
  `MUSICBRAINZ_ADVANCED`): Plex can have two artists of one name as one,
  with both of their albums on its page. Where MusicBrainz plainly knows
  them apart, the other's albums are kept apart, under **Another artist
  called …** at the foot of the page, with what MusicBrainz says to tell
  them apart, and out of the page's Play, Shuffle, Popular tracks and the
  rest of its menu. Only on plain evidence: who the page's artist is (by
  the MusicBrainz id Plex has for them, where MusicBrainz knows them by it,
  or by more of the page being theirs), and the album the other's alone,
  by its very title and year, with nothing like it for the page's artist.
  Never a self-titled album, and nothing for artists with more release
  groups than MusicBrainz is asked for. Anything less, and an album stays
  where Plex has it. **Settings › MusicBrainz** turns it off for you.

### Changed

- **Plex is told nothing of where a request through `/pms/` came from**:
  nginx sent your browser's address (`X-Forwarded-For`, `X-Real-IP`), and
  some Plex versions judge by it whether to let a request in without
  signing in, so a request from an address on that list of theirs (a
  friend on the same VPN, say) could be let in as the server's owner. Now
  every request reaches Plex from the container's own address, as the
  player's checks do (it asks your server through its own nginx). Plex
  sees everyone using the player as the container, so its limits for
  remote streams don't apply to them.
- **Without Node.js in the container** (an image of your own without it),
  there's no `/pms/`: nothing would check what goes through it.
- **`PLEX_SERVER_URL` as a name with more than one address**: nginx takes
  turns between them, so the player can't ask your Plex server how it will
  take each request, and only you get through `/pms/` (the log says so),
  as for a minute after its address changes. Use one fixed address there.

### Fixed

- **A Plex server that had just been set to let the player in without
  signing in** wasn't seen to for up to ten minutes, and meanwhile anyone's
  sign-in went through `/pms/`, where the server could take it for its
  owner's. Whether it does is now asked for each request, and never taken
  from before.
- **The shared AI model, MusicBrainz checks and Spotify imports**, where
  the Plex server lets the player in without signing in: for a couple of
  minutes after the server didn't answer the player, a server token
  anyone made up could be taken as one the server accepts.
- **While plex.tv isn't answering**, nothing waits on it: it's asked again
  every 15 seconds, not for each request.
- **Many sign-ins checked from one address** (behind a reverse proxy, say)
  could keep the server's owner out of `/pms/` for a minute: theirs aren't
  counted now, once plex.tv has said they're theirs, and a sign-in's many
  requests at once (a page of pictures) ask plex.tv once.

## 0.29.0 - 2026-10-28

### New

- **Switch user, for a Plex Home**: where your Plex account is in a Plex
  Home with others, **Settings › Account** has **Switch user** beside
  **Sign out** (and so does choosing a server, for someone in the Home
  with none of theirs). It lists everyone in the Home, and asks for the
  PIN of anyone who has one. Each of you is your own person in the app:
  switching clears everything the device keeps for whoever was signed in,
  as signing out does, and every setting too, the device's own included,
  so nothing of theirs carries over; the next person's settings come from
  their own account, and their playlists, ratings and plays are their own
  in Plex. They stay on the same server and library where they can use
  them. The PIN goes to plex.tv only, and the browser isn't asked to
  keep it. It's part of the app: there's nothing to set.
- **Skip tracks you've rated down**, in **Settings › Playback**, on to
  begin with: a track with a thumbs down, or one star or less (in this
  app or any of Plex's), is never picked for you: not for radio, mixes or
  stations, shuffling an artist or the library, similar tracks, Sonic
  path, the Guest DJs or AI playlists. An album or playlist you play
  yourself plays as it is. Ratings are each Plex account's own, so what
  one person rates down is left out for them alone. In thumbs, a thumbs
  down is now exactly that: two stars, given in another app, is neither
  thumb (it showed as down). A rating changed in another Plex app since
  you rated the track here is the one that counts, once Plex says so.
  Random album picks another album where every track on one is rated
  down.

### Fixed

- **Settings › Account said it couldn't check whether your settings
  follow your account** when it was the page the app opened on (after a
  reload, say): it asked before the app had started keeping them.

### Changed

- **Appears in leaves out playlists of the whole library**, such as
  Plex's All Music: every track is in a smart playlist whose rules are
  the whole library, so it says nothing. Other smart playlists are still
  looked through. Their rules are read once, three at a time, and kept
  until the playlist changes.
- **Back never shows the last person's pages**: after signing out, or
  switching user, going back to a page from before shows Home instead
  (once, pages from before this update do too), as does a tab of theirs
  the browser brings back, without what was typed in it. Another open
  tab keeps nothing more from the moment someone else is signed in, and
  anything it kept in the moment before (its queue, say) goes too.

## 0.28.0 - 2026-10-28

### New

- **Appears in, on artist pages**: your playlists and the library's
  collections with the artist's music in them (their tracks, or tracks
  credited to them, as on a compilation; their albums; them), each saying
  how many of theirs it has, playlists first, each by name. Plex can't be
  asked which playlists hold an artist's music, so the app looks through
  them once the page comes near the section, as no more than their
  tracks' ids and whose they are, and shows each as it's found. What it
  found is kept until a playlist changes, and a track's Appears in uses
  it too, so the next artist's page is quick.
- **Skip live tracks and demos is for everyone**, in **Settings ›
  Playback**: it goes by Plex's kind for the album (a live album, a demo)
  and the track's title. It's off to begin with, and on to begin with
  where `MUSICBRAINZ_ADVANCED` is on, as before, when it was one of the
  MusicBrainz features (which now add their kind for an album Plex hasn't
  typed).

### Fixed

- **Singles & EPs, Live albums, Compilations and the rest were missing
  from artist pages.** Plex lists an artist's albums proper apart from
  their other releases, and the page only had the first list. It now has
  all of them, from Plex alone: the library's albums by the artist, which
  of those are albums proper, the rows Plex has for the artist's page
  (the ones Plexamp shows), and the albums' own release types. They're no
  longer listed under Not in your library either, as if you didn't have
  them.
- **MusicBrainz no longer changes which kind an album in your library
  is.** With the MusicBrainz features on, an album Plex has as an album
  could move to Singles & EPs (Christmas Tree Farm, say), where Plexamp
  keeps it. They're used for Not in your library and original release
  years, as before, and never for how Plex groups what you have.
- **A slow service no longer holds back your playlists.** The Playlists
  tab and a playlist waited for the player's service to say what's shared
  (it asks plex.tv), however long it took. They wait three seconds at
  most now, and what's shared shows once it's in. Till then a playlist
  can't be unlocked for editing, in case it's one shared with you to view
  only.

### Changed

- **The shared AI model's name isn't in the app's public config** any
  more, which anyone could read without signing in. Settings › AI still
  shows it, to the people the model is for.
- **The docs say what each setting turns off**, and that the MusicBrainz
  features add to what Plex says and are needed for nothing else.

## 0.27.0 - 2026-10-28

### New

- **Appears on, on artist pages**, as Plexamp has it: other artists'
  albums with tracks of theirs on (a compilation, a soundtrack, someone
  else's album they're featured on), after their own, newest first, each
  saying whose it is and when. They come from the row Plex has for it on
  the artist's page or, where Plex has none, from Plex's search, which
  finds tracks by who they're by.

### Fixed

- **Singles & EPs, Compilations and the rest on artist pages** could all
  show as Albums, where Plex's details for the albums didn't say what
  kind each is. The app now goes by the rows Plex has for the artist's
  page too (the ones Plexamp shows), so they're grouped as Plexamp groups
  them. An album that Plex has as an album stays one, as it does in
  Plexamp.
- **Appears in left out collections** on Plex servers that refuse to give
  more than 120 of a collection's entries at a time. They're read 120 at
  a time now.

### Changed

- **Appears in is quicker.** Plex says which collections a track, its
  album and its artist are in, so those show straight away instead of
  every collection being looked through. Smart collections still are,
  as their rules decide what's in them. Playlists are looked through as
  their tracks' ids and no more, where Plex can leave the rest out, and
  what was found is kept until a playlist changes, as before.

## 0.26.0 - 2026-10-28

### New

- **MusicBrainz features** (`MUSICBRAINZ_ADVANCED=true`, with
  `MUSICBRAINZ_URL`): the player looks your library's artists up on
  MusicBrainz (their other names, their genres, and their release
  groups: every album, EP and single, its kinds and when it first came
  out), by artist, and keeps what it says for a month, in `/data`. Only
  artists' names go to MusicBrainz: albums' titles are matched in the
  player, and an artist is looked up by the MusicBrainz id Plex has for
  them, where it has one. Off unless the container's host turns them on,
  as they ask about your whole library (a mirror of your own is best:
  musicbrainz.org answers once a second); then each one can be turned
  off for you, in **Settings › MusicBrainz**. When MusicBrainz doesn't
  answer, the player asks it nothing new for a minute, so imports and
  pages don't wait on it artist after artist:
  - **Skip live tracks and demos** (on to begin with): left out of what
    the app picks for you (radio and stations, shuffling an artist or
    your library, the Guest DJs), by their album's kind (Plex's, or
    MusicBrainz's where Plex hasn't one) or their title ("(Live)", "-
    Live at…", "(Demo)", "Rough Mix"). An album or playlist you play
    yourself plays as it is.
  - **Missing albums on artist pages**: **Not in your library**, under
    an artist's albums, lists the release groups MusicBrainz has of
    theirs that your library hasn't, by kind, of the kinds you choose
    (**Kinds…**: albums, singles & EPs, compilations, soundtracks and
    remixes to begin with), each linked to MusicBrainz, to copy or
    download (CSV).
  - **Original release years**: an artist's albums with the year they
    first came out where that's earlier than the year Plex has (a
    remaster's or a reissue's), and in that order, and an album's page
    says when it first came out.
  - **Other names**: an artist who isn't found by their name, importing
    a playlist or checking Missing tracks again, is looked for by the
    other names MusicBrainz has for them (other spellings and scripts,
    what they were called before).
  - **For the server's owner, years and genres to fix** (Settings ›
    MusicBrainz): your albums whose year in Plex isn't the year they
    first came out, and those without a genre that MusicBrainz has
    genres for, fixed in Plex one at a time or all at once, locked so
    Plex's next refresh leaves them (with Undo, for one or all of them).
    Genres go on as your library names them. Albums of one title (a
    self-titled album, say) are told apart by the year Plex has, and
    left alone where they can't be; a year MusicBrainz has as later than
    Plex's is shown, to check, but not fixed with the rest. Plex never
    writes to your files, so the list downloads too, with each album's
    MusicBrainz release group, for MusicBrainz Picard or beets to fix
    their tags.
- With them, an album Plex hasn't matched (one without a release type) is
  grouped on its artist's page by MusicBrainz's kind for it.

### Changed

- Docs: the README, configuration.md, features.md, SECURITY.md, the
  compose file and the Proxmox defaults (`MUSICBRAINZ_ADVANCED`).
- Tests: the mb section (against a copy of the app with
  `MUSICBRAINZ_ADVANCED=true`), unit tests for the service's MusicBrainz
  features, their limits and what's kept, and the container's.

## 0.25.0 - 2026-10-28

### New

- **Your friends' missing tracks reach you, the server's owner, without
  them turning anything on.** When a friend imports a playlist from
  Spotify (or an AI playlist suggests music) and your Plex server doesn't
  have some of it, what's missing is synced into your Missing tracks, with
  their name, so you can see everything that's missing from your server
  and add it. There's no switch for it any more (0.24.0 had friends turn
  on Keep them for your Plex account): their Missing tracks page, Show
  missing tracks and an import's Put what isn't here on Missing tracks say
  that whoever runs the server sees them. What a friend's browser kept
  before goes to their account, and so to you with their name, the first
  time they open 0.25.0: whether they'd kept it on the device in 0.24.0
  or turned keeping it for their account off again. What anyone asks an AI for,
  and their Spotify playlists' names, still never leave the device they
  asked on, and friends still see only their own.
  `SYNC_MISSING_TRACKS=false` keeps each browser's list its own.
- **Singles & EPs, Compilations and the rest on artist pages**, as
  Plexamp has them: Albums, then Singles & EPs, Live albums,
  Compilations, Soundtracks, Remixes, DJ mixes, Mixtapes and Demos, from
  Plex's release types. Plex's listing of an artist's albums doesn't say
  which kind each is, so they all showed as Albums before: the app now
  asks for the albums' details (one request for every 40, kept a while).
- **Similar artists, Sonically similar artists and Styles on artist
  pages.** Similar artists are the ones Plex says are like them that your
  library has; Sonically similar artists, those that sound like them
  (Plex's sonic analysis); each a shelf, with a page of more (›). Styles
  open your library's artists of that style.
- **Smart crossfade length.** Over a quiet ending, a Smart crossfade
  lasts as long as the ending takes to go nearly silent, so the next
  track reaches full volume just as this one fades away (at least 2
  seconds, at most 15): quick where the ending is nearly silent already,
  until the music ends where it never gets that quiet. A track that ends
  cold fades for Crossfade length, as before.
- **`WEBSOCKETS`**: `auto` (the default) uses WebSockets for live updates,
  and where they don't get through (some proxies and firewalls block
  them), whatever does: Plex's event stream, or checking every minute.
  `on` uses WebSockets only, `off` never. `DISABLE_WEBSOCKETS=true` still
  means `off`. (`true` isn't taken, as it could mean `auto` or `on`: the
  container says so, and doesn't start.)

### Changed

- **One setting for codec information**: Settings › Experience › Show
  codec information turns formats and quality on or off everywhere (on
  album pages, over covers, in search and in the player), in place of
  Show album codec badges, Show codec badges on covers, Show formats in
  search and the player's Show codec. Off if you'd turned all four off.
- **Live updates are the player's choice** (`WEBSOCKETS`), not each
  device's: Settings › Connection › Live updates shows how this device
  gets them, and why, and Test connection there starts them again from
  the top. Without WebSockets and Off went: a device that had one of them
  follows the player now (`WEBSOCKETS=off` is Off for everyone).
- **A Spotify playlist is counted by twelve bits of a hash of its name**
  on Missing tracks (one name in 4,096 has the same), not the whole
  hash: too few to work a name out from (a list of 100,000 names leaves
  about 24 for each), though a single likely guess could still be
  checked against it by someone who can read the player's files. What
  was kept before is cut down the first time 0.25.0 reads it, on the
  player and in each browser, and as changes made before it are sent.
  Now and then, two of someone's playlists count as one.
- New Proxmox installs write `WEBSOCKETS=auto` in their settings; existing
  ones keep theirs (`DISABLE_WEBSOCKETS=` empty is `auto`).
- Docs: the README, configuration.md (WEBSOCKETS, SYNC_MISSING_TRACKS and
  live updates), ai.md, features.md, SECURITY.md, troubleshooting.md, the
  compose file and the Proxmox defaults.
- Tests: the missingsync section (a friend's list going to their account
  as they use it, and from before; no switch; playlists counted from
  before cut down), wsonly (WEBSOCKETS=on), the artist page, smart
  crossfade length, the codec setting and its migration, unit tests for
  the service's lists and settings file, listId and names in other
  scripts, and the container's (WEBSOCKETS, and true refused).

### Fixed

- **Names in other scripts** (宇多田ヒカル, Кино, 방탄소년단, and those with
  numbers too, like 久石譲's 第9番) are told apart wherever the app compares
  names: before, all that was left of one was its Latin letters and
  numbers, if any, so most came out the same, or as nothing. Importing a
  playlist, or a playlist backup, found none of their tracks, even by
  Plex id; two songs of the same title by two such artists were one on
  Missing tracks, as were 第9番 and 9月; an AI playlist's suggestion could
  be taken for the wrong song; a check on MusicBrainz took an artist in
  that script for made up, and a song by one for real if anyone at all
  had a song of that title; and searching a list in that script didn't
  narrow it. Arabic and Hebrew are the same with their vowel points or
  without, Greek in capitals (which go without accents) or not, Russian
  with ё or е, and Persian typed with Arabic's ي and ك or not; and a
  title in Chinese, Japanese or Korean is no longer taken for one a
  character different from it, as a typo would be. Names of Latin
  letters and numbers alone are compared as before (with an ʻokina or an
  apostrophe, Kamakawiwoʻole is Kamakawiwo'ole). Songs that were one
  entry on Missing tracks can't be told apart again: import those
  playlists again to list them all. (One of those names taken off a list
  by a tab still open on an older version, or by a change made offline
  before, comes back: take it off again once that tab's reloaded.)
- **A title with another number isn't taken for the same song**:
  Symphony No. 5 for No. 6, BWV 846 for 847, "Song 2" for "Song 3" (in
  any script's digits), as a typo a letter different would be. (No. 02
  is still No. 2.) A playlist imported from Spotify could get the wrong
  one, and a suggestion of one the library hadn't wasn't listed as
  missing.

## 0.24.0 - 2026-10-28

### New

- **Missing tracks follow your Plex account.** The player can keep each
  account's list for each Plex server (in `/data`), so every browser it
  signs in on has the same one: what's added or taken off on one is on
  the others when they next look (as the app opens or is shown again,
  every few minutes while it's on screen, and when Missing tracks is
  opened). A change made offline goes once the player can be reached.
  The first time a browser that had a list of its own meets the
  account's, the two are put together. What anyone asks an AI for, and
  their Spotify playlists' names, never leave the device they asked on:
  another device shows the rest (a Spotify one's playlists are counted
  by a short hash of each name).
- **The server's owner sees everyone's who keeps theirs.** Signed in as
  the owner of the Plex server (plex.tv says who that is), your list is
  kept for your account as you use it, and Missing tracks has your
  friends' that are kept for theirs too: what their AI playlists and
  Spotify imports didn't find, whose each is (their names as your Plex
  friends) and how often in all, never what they asked for or what their
  playlists are called. Taking one off, Clear the list and Check again
  change everyone's list then, friends' too; Check on MusicBrainz checks
  your own. The spreadsheet has them all, without whose.
- **A friend's stays on their device until they choose**: **Keep them
  for your Plex account**, on Missing tracks and under Settings › AI ›
  Show missing tracks, says that whoever runs the server (and the
  player) can see them then. Nothing of their list goes to the player
  before. Turned off, theirs is taken off the player, and each of their
  devices keeps its own. Friends never see anyone's but their own.
- `SYNC_MISSING_TRACKS=false` keeps each browser's list its own, as
  before.

### Changed

- Under an AI playlist, Not in your library says where its missing
  tracks are kept, when that's for your account; so do Show missing
  tracks and an import's Put what isn't here on Missing tracks.
- Signing out says Missing tracks kept for your account stay with it.
- Tests: the missingsync section (two browsers of one account, a friend
  before and after they keep theirs for their account, the owner,
  offline, signing out and in over someone), unit tests for the lists the
  service keeps, and the container's.

## 0.23.0 - 2026-10-27

### New

- **Each album's format over its cover**, as you browse (an artist's
  albums, the album lists, Home, collections), as on its page: FLAC 24/96
  in gold for high resolution, FLAC 16/44.1, MP3, or Mixed for an album
  of several formats, so an album and its hi-res edition can be told
  apart. Albums in search have theirs before the artist, as tracks do.
  Your server is asked about each album once it's been in view for a
  moment (not what's scrolled past), a few at a time, and what it says
  is kept while the app's open (for an hour, or until a scan of the
  library ends). **Settings › Experience › Show codec badges on covers**
  turns them off.
- **A menu on every album, playlist and collection cover**: the ⋯ in the
  corner of its artwork (with the play buttons, when the pointer's over
  it), or a long press on a touch screen. Albums in search have a ⋯ too.
  An album's has Play next, Add to queue, Add to playlist…, Select, and
  Go to album or artist.
- **Choose several tracks or albums at once**, and play them, queue them
  (next, or at the end) or add them to a playlist together: **Select**
  in a track's or album's menu, or on a computer Ctrl-click (⌘-click on
  a Mac) or Shift-click (on a cover, instead of opening it in a new tab
  or window). While choosing, a tap chooses or lets go, Shift-click
  chooses everything from the one chosen last, and Ctrl+A or Select all
  everything loaded in that list. What's chosen stays chosen as you
  search again, sort the list another way or take a filter off, so songs
  from several searches can go into one playlist. Albums go in by their
  tracks: those on the page in the order they're shown, the rest in the
  order they were chosen. The server's admin can add them to a
  collection too (of one kind). Doing one of those lets go of what it
  was done with, once it's in; ✕, Esc or another page stops. Not Up
  next's own tracks, nor an unlocked playlist's.

### Changed

- **Now Playing shows the file's format as a badge**, as album pages do
  (FLAC 16/44.1, gold for high resolution; MP3 320), with the rating to
  its right. Converted as it plays, the badge is dimmed, with the
  bitrate it plays at after it.
- An album's Play next and Add to queue say how many tracks went in, as
  a playlist's do.
- Fixed: Play next or Add to queue in a Play Together session (a whole
  playlist, artist or collection) said up to 1,000 tracks went in. 500
  do, the most a session takes at once, and it says so.

## 0.22.0 - 2026-10-27

### New

- **Your Spotify playlists, from Spotify's download of your data**
  (Search › From Spotify): all your playlists, however long, and
  your Liked Songs, with a free Spotify account. Off unless it's turned
  on with `SPOTIFY_FILE_IMPORT=true` on the container, for now, while
  it's tried with real downloads from Spotify. Spotify only lets other
  apps read your playlists through its developer programme (Premium, and
  five people at most), so the app walks you through asking Spotify for
  your data instead, and choosing just its playlist files:
  `Playlist1.json` (and `Playlist2.json` and so on) and
  `YourLibrary.json`. Only files with those names are opened, in the
  browser; any other, the ZIP included, is turned away unread, as the
  rest of the download is your personal details. Of them, only playlist
  names and each track's title, artist and album are kept. You choose
  which playlists to make (the files can be dropped on the guide, too);
  those found in your library make them, and what isn't goes on Missing
  tracks, as before.
- **Each way of importing from Spotify has its own setting, and each is
  off unless it's turned on**: `SPOTIFY_FILE_IMPORT` for the download of
  your data, and `SPOTIFY_LINK_IMPORT` for one public playlist straight
  away from its link (its first 100 tracks), as `SPOTIFY_IMPORT` did,
  which still works (`SPOTIFY_LINK_IMPORT`, when set, wins). With both
  on, the link is **Use a link instead**; with the link alone, From
  Spotify goes straight to it, as before.

### Changed

- **The `/pms/` proxy's sign-in check is given only each request's
  token** (with `PLEX_SERVER_URL`): it was given the whole address, with
  what's searched for in it, which the service never used or kept, but
  needn't have had.
- **Missing tracks keeps the latest 500 that AI playlists suggested, and
  apart from those the latest 1,000 from Spotify, for each server**, so
  a big Spotify import can't push the rest out. It was 500 in all. Each
  playlist imported says how many of its are on the list once the rest
  have come in, when there wasn't room for them all: its spreadsheet has
  them all.
- A song from Spotify on Missing tracks counts once for each playlist
  it's in (up to "20+"), however often a playlist is imported: it counted
  each import. One that comes from somewhere else next (from a playlist,
  then an AI's suggestion) is counted afresh from there.
- Fixed: a song on Missing tracks from a Spotify playlist was taken off
  when an AI playlist suggested it too and MusicBrainz didn't know it,
  and one an AI suggested after could then be taken off by Check on
  MusicBrainz. Songs from Spotify are real, and stay so.
- An import's playlist with none of its tracks found (so not made) lists
  them too, to copy or save as a spreadsheet.
- A file dropped on the page by mistake isn't opened in its place, which
  left the player.

## 0.21.1 - 2026-10-26

### Changed

- **Debug mode logs every pause, and what caused it**: the play button,
  the space bar, media keys, a headset or the system's media controls,
  another of your devices (by name), Play Together, the sleep timer, the
  end of the queue, tracks that won't play, or the browser itself (the
  system pausing it, say, with Media keys and lock screen off). The
  service logs which of your devices sends the one that plays a command
  (only what kind: pause, next), and a playing device it stops hearing
  from. A track still waiting for data after 8 seconds is logged as it
  waits, and so is a device losing touch with the service, and getting it
  back. What every open player asks every few seconds (your devices
  waiting for news, the playing one's report, Play Together looking for
  invitations) is left out of the log, unless it goes wrong.
- A pause sent from another of your devices says so on the one that
  plays: "Paused from Firefox on Windows".

### Fixed

- A file played as it is that stops coming part-way, its connection
  held open with nothing more arriving (as through a proxy that's
  stopped passing it on), is loaded again from where it got to after 30
  seconds, once a track. It waited for ever. One that stops as it fades
  out into the next track gives way to it after 3 seconds: the fade
  waited with it.
- Another of your devices takes over once it's playing, not as it starts
  to: a play there that didn't start (the browser wanting a tap first,
  say) stopped the music everywhere.
- A play, pause, skip or seek from another device that took more than
  30 seconds to reach the one playing (out of touch meanwhile) is let go,
  rather than done out of nowhere.
- On big screens, the bar at the top of Settings and the other pages
  kept to a column in the middle goes right across, as on other pages,
  rather than stopping at the column's edges.

## 0.21.0 - 2026-10-23

### New

- **Keep played tracks** (Settings › Playback, 1 to start with, up to
  5): the last tracks played stay in memory, so going back to one plays
  it at once, even with a slow or dropped connection, and so does the one
  gone back from. What was loaded ahead is kept as it is (a file still
  loading when it starts playing goes on loading). A converted track is
  kept as it came in, with no second stream of it; a file that came in as
  it played is read again into memory once the tracks ahead are in, with
  Load ahead on (off, it isn't read twice). The tracks ahead come first:
  those played make room for them, the furthest back first, and one still
  being read waits, part-read, while a track ahead loads. Played again, a
  track is another playback as far as Plex is concerned.
- **Use your own Ollama server even when the player shares a model**
  (Settings › AI › My own Ollama server): for anyone the player's model
  isn't for (someone signed in to a Plex server of their own, say), or
  who'd rather use theirs. The browser talks to it directly, never
  through the player, and its address and key stay on the device.
  Someone the player's model isn't for is told so, and pointed there.
  Nothing about the player's own AI server is shown, as before, but the
  name of its model and whether it's ready.

### Fixed

- **A track no longer stops, now and then, as it starts** (the first one
  played after opening the page, and on taking over from another of your
  devices or joining Play Together), in Chrome, Edge and other browsers
  built on Chromium. The silent sound that warms up the second player
  could stop it, so it's muted now, except in Safari and on iPhones and
  iPads, where it's as before.

## 0.20.0 - 2026-10-23

### New

- **Load ahead goes up to 10 tracks**, each choice saying about how much
  memory it takes (as MP3 and FLAC, or at the bitrate tracks are converted
  to), and it loads the next track to start with. Until the track playing
  has all it needs, loading ahead is held back: small parts, each with a
  rest, so it takes half the connection at most and leaves the track
  playing at least twice its bitrate (on a connection too slow for that,
  a small part every half a minute). Once it's all in, the next tracks
  load as fast as the connection allows. A browser keeps up to 512 MB
  (Chrome and Edge over HTTPS, by how much memory the device has;
  otherwise 384 MB, or 256 MB on a phone or tablet), and none of a track
  once it's played.
- **Loudness levelling is on to start with**: louder tracks turned down to
  match quieter ones, never up, and each device loads the next track
  ahead. Both started off in 0.19.0, so where they're still off from then
  (on a device, or in the settings kept for your account) they're turned
  on, once; turn either off again in Settings › Playback.
- **Searching within a list shows what matches as you type**: "strokes"
  in Artists shows The Strokes, with no "In the name" to choose first. A
  matching genre, style or mood is still offered above it.

### Fixed

- **A track loaded ahead plays from memory, as it is, when you skip to
  it.** Pressing Next (or choosing the next track in Up next) well before
  the change of track, or at any change of track with gapless playback
  and crossfades both off, what was loaded for it was let go just as it
  was about to play, and it played converted by the server instead (a
  converted track, from the network). In 0.19.0 that was only with Load
  ahead turned on.
- **Plex hears that a track stopped when you play something else in its
  place** (an album, a playlist, a mix). 0.19.0 said nothing then, and
  earlier versions said it of the wrong track, so Plex went on showing it
  as playing for a while.
- **Search's library lists no longer jump about as their counts load**:
  each has its place from the start, and the counts are kept in the
  browser (just the numbers, until you sign out), so they show at once
  next time while your server is asked again.
- **What you'd searched for no longer stays in the tab after signing
  out.** It was kept with the browser's own history of the tab too, which
  no page can clear. It's kept only in the tab's own storage now, which
  signing out clears.

## 0.19.0 - 2026-10-22

### New

- **A favourite tick to rate tracks**, as the rating system to start with:
  a ring beside each track and in Now Playing. Ticked (green), a track is
  five stars in Plex and goes in ❤️ Tracks; unticked, it has no rating
  and comes out. Five stars and thumbs are still in Settings › Experience
  › Rating system; half stars are gone. Settings on five stars or half
  stars move to the tick: choose Five stars again there to keep stars.
- **Your settings follow your Plex account**: any browser you sign in on
  with the same player has them, the Home screen too, kept for your
  account by the container (`settings.json` in `/data`; `SYNC_SETTINGS=false`
  turns it off). Streaming quality, connection settings, the player name,
  sharing with your devices, playback speed, Load ahead and your own AI
  server stay each device's own. The first time a browser has them, what
  you'd changed on it stays (and goes to your other devices); a change
  made offline, or as a tab closed, is sent next time, unless it's been
  changed elsewhere since; after someone signs out of a browser, what it
  has never goes to the next account. Settings › Account › On all your
  devices turns it off for your account.
- **One Home screen layout** for every library and server (each library
  had its own): the one for the library you're in carries on.
- **Load ahead** (Settings › Playback, each device's own): the next 1 to 3
  tracks loaded in full, so a dropped or slow connection doesn't stop the
  music at the next track. They load only while the track playing has
  what it needs (waiting whenever it needs more), a part at a time, and
  the browser keeps them only while they're wanted (300 MB at most; not
  saved, nor in its cache).
- **Loudness levelling** (Settings › Playback, off to start with): louder
  tracks turned down to match quieter ones, from your server's loudness
  analysis, to the level Spotify and TIDAL play at. Nothing is turned up,
  so nothing distorts, and no preamp or limiter is needed. Albums played
  in order keep their own ups and downs. Not on iPhone or iPad.
- **Playlist radio**, on a playlist's page and in its menu: some of the
  playlist, mixed with tracks that sound like it (or more from its
  artists), and **Favourites radio** in Home › Stations: the artists in
  ❤️ Tracks, and artists like them.

### Fixed

- **Play Together told Plex the wrong track had stopped** when a session
  changed track (joining it, or anyone skipping): the new track, at the
  old one's position, which Plex could count as a play. The track left is
  now the one, as its own playback.

## 0.18.3 - 2026-10-22

### Fixed

- **Playback cutting out in a track's last 30 seconds** on a slow
  connection (playing from home at work, say), then skipping: that's when
  the next track starts loading, for a crossfade or a gapless change, and
  its download took what the track still playing needed. The next track
  now waits until the one playing has loaded to its end (or has plenty
  buffered), and a converted next track loads only its first seconds
  until it plays.
- **Converted tracks cutting out now and then**: a dropped connection with
  plenty still buffered is now tried again on the same stream up to four
  times, rather than once, before the stream is started again (which is
  heard as a gap). (0.18.1 said converted tracks would buffer a minute
  ahead: for music, hls.js already loads the whole track, or ten minutes
  of it, as it still does.)
- **Changing Streaming quality takes effect straight away.** Switching back
  to Original (say) left the track playing converted, and the next one too
  if it had started loading; a converted stream started again after a
  failure stayed converted. The track playing now carries on from where it
  is, the new way, and so does the next one, from one bitrate to another
  too (High to Data saver, say). A track the server converts because the
  file doesn't play as it is here stays converted, at the new bitrate.
  During a crossfade, the change waits until it's done; while paused,
  until you play again (nothing loads meanwhile).
- **A crossfade into a track that hasn't loaded yet** (on a slow
  connection) no longer fades the track playing out into silence: it plays
  on until the next one sounds (or holds, if the next one stops for data
  part-way), and the fade fits into what's left. With Smart crossfade, a
  converted next track loads far enough to start where its music does.
- A track playing as it is (FLAC, say) whose connection drops is loaded
  again from where it was, once, before the server is asked to convert it
  (then only until Streaming quality is changed).
- With `DEBUG=true`, the container's log says when playback had to wait
  for data part-way through a track: for how long, how much was buffered,
  and whether the next track was loading.

## 0.18.2 - 2026-10-22

### Fixed

Converted tracks, when their stream fails (new in 0.18.1):

- A stream started again that failed again before it played anything
  started the track over from the top. It starts where the track got to.
- A problem decoding the stream (rather than a dropped connection) could
  leave the track silent, with play and pause doing nothing. The stream
  starts again from there instead (or, in the track's last seconds, the
  next track plays). So does a stream that fails before anything has
  loaded, when the track was to start near its end.
- In Play Together, a track this device couldn't play as it is, with the
  session paused, could stop the player working until the page was
  reloaded.
- A track that came in through a gapless change or a crossfade only got
  one try at starting its stream again, not three.
- Moving back in a track whose stream had stopped a few seconds short of
  its end got stuck; it starts again from there, with its tries counted
  afresh (Previous could skip it). Moving in a track while its stream was
  being started again was undone.
- A stream that stopped close to a crossfade could start again in the
  middle of the fade. The track ends where what's buffered does, and the
  fade carries on.
- Play reports for a queue of one track on repeat, or for a converted
  track sent to AirPlay from Safari, could name the wrong playback.

## 0.18.1 - 2026-10-22

### Fixed

- **Tracks the server converts were skipped part-way** ("Can't play …
  Skipping."), on networks that drop a connection now and then (office
  proxies in particular), or when the server stopped the stream: one
  hiccup was enough. Now:
  - the stream's playlist is tried again when the connection drops, or
    the server is slow to start the conversion, rather than given up on
    at once (its parts already were);
  - a stream that stops part-way is started again from where it got to,
    after what's already buffered has played, so you hear at most a moment's
    gap; with plenty still buffered, a dropped connection carries on on
    the same stream, without a gap at all;
  - a stream that stops a few seconds short of the end ends there, and the
    next track plays;
  - a track is only skipped if its stream keeps failing at the same place
    (three times, or twice for one that never started), as before.
- Each track now plays as **its own playback** for the server: its stream
  and its play reports say which (Plex's `X-Plex-Session-Identifier`).
  Every track (and every tab) had the same one, and the next track's
  stream starts while one ends, so a server could take that as the
  playback moving on and stop the stream still playing.
- A converted track buffers a minute ahead (it was 30 seconds), to ride
  out a slow patch.
- With `DEBUG=true`, the container's log says what went wrong in a
  converted stream (which part, and what the server answered) and what
  the player did about it.

## 0.18.0 - 2026-10-21

### Added

- **Search › From Spotify** (with `SPOTIFY_IMPORT=true` on the container,
  off unless you turn it on): paste a Spotify playlist's link, see the
  playlist as Spotify has it (its name, who made it, how many tracks and
  how long), name it, and the tracks your library has make a playlist here
  in the same order. Spotify's extras on a title ("Song - Remastered
  2011", "(feat. …)") and lists of artists don't get in the way of finding
  them. What isn't found is listed, to copy or save, and goes on **Missing
  tracks**, saying which Spotify playlist it was in (unless that's turned
  off for the import). Spotify's API only gives a playlist's tracks to the
  account that owns it, so the container reads the page Spotify shows
  anyone for the playlist: public playlists only, their first 100 tracks
  at most, and only for as long as Spotify keeps that page as it is. Only
  the playlist's id goes to Spotify, from the container (see
  [SECURITY.md](SECURITY.md#spotify-imports)).
- Missing tracks' spreadsheet says where each came from (an AI playlist or
  a Spotify playlist), in a new last column.

## 0.17.1 - 2026-10-21

### Changed

- **No Show all beside a shelf's arrows**: with a mouse, the shelf's title
  opens the whole list (it's underlined as the pointer goes over it), and
  the arrows are all there is on the right.

## 0.17.0 - 2026-10-21

### Fixed

- **Plex servers could only be reached through the container** (with
  `PLEX_SERVER_URL` set), or not at all, since 0.16.0. That includes
  servers shared with you, which the container doesn't reach for you.
  0.16.0 asked each route who it was without your sign-in, and a Plex
  server only lets a web page read its answer when the request carries
  one, so every route looked as if it didn't answer ("Didn't answer this
  browser"). Opening the address in a tab worked, as a tab isn't held to
  that rule. Routes are asked with the server's sign-in again, but only
  where it stays private, as before: `https://` addresses, plain `http://`
  on your home network, and the container. A route still only counts if
  it's your server that answers (see
  [SECURITY.md](SECURITY.md#routes-to-your-server)).
- On artist pages, **Show more** under Popular tracks lines up with the
  tracks.

### Changed

- **Full screen on a computer uses the whole screen.** Pages to browse
  (Home, the library, albums, artists, playlists, search) are no longer
  held to 1500 pixels at the left, and artwork grows with the window on
  big screens, so shelves and grids fill it. Settings, Play Together, the
  AI playlist and Sonic path keep to a column in the middle, as wide as on
  half the screen. Now Playing's artwork is bigger there too, and artist
  pages ask Plex for a photo as big as the banner it fills.
- **The arrows by a shelf's heading scroll the shelf** (with a mouse):
  › moves it on a screenful, so the card that was cut off comes first, ‹
  appears once it has moved and goes back, and neither shows when it all
  fits. The title, or **Show all**, opens the whole list, as the arrow did.
  On a touch screen shelves are swiped and the heading opens the list, as
  before.
- **Proxmox VE: `update-plexamp-web --verbose`** follows the update step
  by step: the installer it downloads, apt's own output, the downloads
  (and the checksum hls.js matched), what goes where, and the services
  restarting with what they logged; a step that fails says which line it
  stopped at. `--help` says how to use it. The `update-plexamp-web` that
  0.16.1 and earlier put in place doesn't know `--verbose` yet, but passes
  `PW_VERBOSE=1` on: `pct exec <ID> -- env PW_VERBOSE=1 update-plexamp-web`.
  The one-line install takes `PW_VERBOSE=1` too (also for what it runs on
  the node), and an update says which version it came from.

## 0.16.1 - 2026-10-21

### Fixed

- **Proxmox VE: `update-plexamp-web` ended with `Syntax error: ")"
  unexpected`** after updating to 0.16.0. The update itself had finished:
  the installer the command runs puts a new copy of the command in place,
  and it did that by changing the file the running command was reading,
  so the shell carried on into the new copy from where the old one ended,
  partway through a comment. Nothing else ran. The installer now puts its
  commands in place without touching the file a running one reads, and
  the command reads all of itself before any of it runs. Updating from
  0.16.0 to this is clean.
- The installer restarts the player once rather than twice (restarting
  its settings already restarted the service).

## 0.16.0 - 2026-10-21

A security and privacy review: what it found, and what changed, is in
[SECURITY.md](SECURITY.md#0160).

### Changed

- **Routes are only tried when you test the connection.** Settings ›
  Connection shows them after **Test connection**, rather than trying each
  one whenever the page opens. Each is tried without your token now, and
  only counts if it's your server that answers. Over the internet only a
  server's `https://` addresses are used (a plain `http://` one would carry
  your sign-in unencrypted), as in Plex's own apps: a server with secure
  connections turned off is reached through Plex's relay instead.
- **Missing tracks are kept for each Plex server.** Settings › AI ›
  Missing tracks shows the list for the server in use, Check again looks in
  that server's library, and clearing it leaves other servers' lists. The
  spreadsheet, copy and share leave out what you asked the AI for.
- **Signing out clears everything that's yours on the device**: the
  queue and lists as before, and now anything for the AI (its address,
  model and your notes), the player's name and Home layouts. How the app
  looks and plays stays. The page loads afresh, other tabs signed in sign
  out too, and the browser is asked to forget the artwork it kept from the
  player (over HTTPS).
- **Searches aren't in the page's address**, so they stay out of the
  browser's history. Back and a reload still bring them back.
- **Play on with Plex players needs `PLEX_SERVER_URL`**, and is for the
  server's owner: without it, anyone signed in to Plex could have the
  container send requests around its network. AirPlay and Cast aren't
  affected, and are given the server's temporary token for the server in
  use only (nothing is sent until there is one).
- **With `PLEX_SERVER_URL` set, the container's service is for the people
  who can use that server**: Play Together, your devices and shared
  playlists too (on that server, or another of theirs), as the shared AI
  model and MusicBrainz checks already were.
- **A Plex server the container can't check** (a self-signed certificate,
  say) lets nobody through `/pms/`, where it let everybody through, and at
  an `https://` name nginx checks its certificate too.
- **The shared AI model's errors are plain**: what Ollama says (which can
  name the AI server's address and what's on it), when it turns a chat down
  or stops partway through one, goes to the container's log. The container
  also decides how much memory a chat takes (its context, and that the
  model stays loaded 15 minutes), and asks Ollama again without `think`,
  or with plain JSON, itself.
- **The documentation is in [docs/](docs/)**: a short README with setting
  it up first, then setup, configuration, features, AI, troubleshooting and
  development guides, and [SECURITY.md](SECURITY.md). `docker-compose.yml`
  has its notes in one header above the settings, and sets
  `no-new-privileges`.
- **The image is built on nginx 1.30**, its stable branch (1.27 no longer
  gets security fixes), with Alpine's security fixes since.
- **Proxmox VE**: the one-line install starts from the `stable` branch,
  falls back to `main` only while there's no `stable` (never because a
  download failed), and runs nothing unless all of it was downloaded, nor
  does the installer it fetches, then or in `update-plexamp-web`. The
  service can't gain capabilities.

### Fixed

- The service read a backslash in a path as `/`, where nginx doesn't, so
  the paths nginx keeps from browsers (its sign-in checks for `/pms/`, the
  AI model's own) could be reached directly. Only plain paths are
  answered, and those only when nginx sent them.
- Made-up tokens could each make the container ask plex.tv: new sign-ins
  are checked a few a minute from each address, each token once however
  many requests ask, and plex.tv's answers are capped, without following
  redirects. Many addresses at once no longer reset everyone's rate
  limits.
- Debug mode's redaction could be made to take a very long time, and
  missed tokens inside other addresses and in headers; browsers' lines are
  limited per minute.
- A setting with a line break in it passed the start-up checks (only its
  first line was checked), so it could add to nginx's settings or the
  app's `config.js`.
- Converted streams' session ids, which are all their files are fetched by,
  could be worked out from the device's id. They're random.
- The browser could keep answers from Plex and the service, whose addresses
  have tokens in them (artwork aside).
- A shared playlist being brought up to date when you signed out could save
  to the device, or say it changed, after signing out.
- Plex can't set cookies for the player's address, only WebSocket upgrades
  reach Plex, and nothing whose name starts with a dot is served.
- CI: each job has only the permissions it needs, actions are pinned to
  commits, and the shellcheck it downloads is checked.

## 0.15.0 - 2026-10-21

### Added

- **Routes, in Settings › Connection.** Each way this browser can reach
  your server (on your network, through this container, over the
  internet, Plex's relay), tried, with how long each took or why it didn't
  answer, and which one is in use. The connection says why it's the one in
  use. With `PLEX_SERVER_URL` set, **Route to the server** chooses: the best
  that answers (as before), always through this container, or straight to
  the server (through the container only when its own addresses don't
  answer).
- **Converted tracks are marked** in Now Playing, by their bitrate. Hover
  over the mark, or tap it, to see why your server converts the track (the
  Streaming quality chosen, or a format this browser can't play), with a
  way to the setting.
- **Tracks an import didn't find, with their albums.** The list shows each
  one's album, year, number and length, Copy the list adds the album, and
  Save as a spreadsheet (CSV) has the lot.

### Changed

- **The sleep timer's button is off to begin with.** Settings › Experience
  › Player › Sleep timer adds it to the player. A timer that's set goes
  when it's turned off.
- **The server this container is set up for is listed once** in
  Settings › Source: as that server ("also set up for this app") when
  it's one of yours on plex.tv, rather than again as "Server set up for
  this app".
- **Importing looks in every music library on the server**, the one in
  use first, and last on a track's album, by its number there (for a title
  written differently, "Song - 2011 Remaster", say).
- **A track already at the Streaming quality chosen, or lower** (a 128 kbps
  MP3 with High chosen, say), plays as it is rather than being converted.
- Going through this container, the app also looks for a better route when
  it starts (back on your network, say).
- **Test connection** waits 15 seconds, and through this container says
  which part didn't answer: the container, or the server behind it.

## 0.14.0 - 2026-10-21

### Added

- **Shared playlists.** Share a playlist with Plex friends who can use your
  server (Share with friends…, in its menu), letting each edit it or only
  view and play it. They find it on their Playlists tab, under Shared with
  you (a dot on the tab says so), and add it as a playlist of their own in
  Plex. Everyone's copy is kept the same: a change made in plexamp-web goes
  in straight away, and one made in another app (Plexamp, say) the next
  time that person opens plexamp-web. When two people change it meanwhile,
  both changes are kept; someone who can only view it has theirs undone.
  A mark at the top left of its picture shows it's shared. Stop sharing it,
  or delete it, and everyone keeps their copy, without the mark. Each
  browser changes its own person's copy with its own sign-in, so no one's
  Plex sign-in is shared or kept. The player keeps what's shared in `/data`
  (`/var/lib/plexamp-web` on Proxmox): give the container a volume there,
  as `docker-compose.yml` now does. `PLAYLIST_SHARING=false` turns it off.
- **Playlist files.** Export a playlist to a file from its menu, or back up
  all of yours in one (the Playlists tab's ⋯ menu), to import again later
  (after a Plex server is set up again, say) or for a friend with access to
  your server to import. A file has each track's title, artist, album,
  number and length, and Plex's ids for it, and nothing else about the
  server. Importing finds each track by its id on the same server, by
  Plex's id for the recording on a server set up again, or by title and
  artist elsewhere, and lists what isn't found.
- **Quiet endings.** Smart crossfade starts the next track over a quiet
  ending (a beat ticking on under a fade, a hushed outro: 20 dB under the
  rest of the track), up to 15 seconds before the music stops, rather than
  5 seconds before the end of the file. Settings › Playback › Quiet endings
  sets how quiet (15, 20 or 25 dB, or never).
- **Check on MusicBrainz** on the Missing tracks list, with MusicBrainz set
  up: those listed before they were checked are looked up, and what
  MusicBrainz doesn't know (most likely made up) and albums taken for songs
  come off the list, with Undo. Those it knows are marked On MusicBrainz.
- **A × to clear an AI playlist's description**, as in search (Escape
  too).

### Changed

- **`docker-compose.yml` has `MUSICBRAINZ_URL` for musicbrainz.org,
  commented out**, saying what turning it on sends where. The Proxmox
  settings file says so too.
- **The service's settings are root's, in a folder only root can change**
  (`/run/plexamp-web`), readable by the service; its socket has a folder
  of its own inside (`/run/plexamp-web/socket`). On Proxmox both were the
  service's before, so a service that had been taken over could have had
  root write to a file of its choosing at the next start. The start-up
  script also refuses a `SERVICE_USER` that doesn't exist (the service
  would have stayed root), and a `RUN_DIR` outside `/run`.

## 0.13.0 - 2026-10-20

### Added

- **Numbered track lists.** Playlists, collections, AI playlists, top
  tracks and the library's track lists number their tracks, and, where the
  screen is wide enough, show each one's album in a column of its own (a
  tap opens it). The numbers follow the tracks as you drag, sort or remove
  them.
- **One of each in search.** A song or album your library has more than
  once (an album and its hi-res edition, a song on its album and on a
  best-of) shows once, as the best-sounding copy: lossless over lossy, then
  the higher bitrate. A radio edit, a few seconds shorter or more, still
  shows on its own.
- **Formats in search**: each track's format before its artist (FLAC
  24/96, MP3 320), hi-res marked. Settings › Experience › Show formats in
  search turns them off.

### Changed

- **MusicBrainz is the container's choice.** `MUSICBRAINZ_URL` says which
  MusicBrainz to check AI playlists' suggestions with: musicbrainz.org, or a
  server of your own (a MusicBrainz Docker mirror, with its search
  indexes), so names needn't leave your network. Not set, nothing is
  checked and nothing goes to MusicBrainz; in 0.12.0 musicbrainz.org was
  offered unless `MUSICBRAINZ=false` (`MUSICBRAINZ=true` alone still means
  musicbrainz.org). Your own server is asked as fast as it answers, one
  request at a time; musicbrainz.org once a second at most. MusicBrainz
  needs no API key.
- **Suggestions are checked as the AI playlist is made**, not on the
  Missing tracks list: Not in your library says which were left out, as
  MusicBrainz doesn't know them (most likely made up) or they're albums, and
  only the rest go on the list. The list has no MusicBrainz controls any
  more, and what 0.12.0 kept on it hidden goes. Checking is on to begin
  with, where the container has a MusicBrainz to ask.
- **DJ Bridge plays one track** between each of yours and the next: the
  one in the middle of the path Plex finds between them. 0.12.0 played up
  to four, and in a big library nearly always four, as Plex rarely says how
  far apart two tracks are.
- **The AI DJ varies its artists**: never the artist playing or the last
  few, their best-known songs (Plex's popular tracks) where it has them,
  from artists who sound like what's playing, who Plex says are similar, or
  who share the genre of the track it started on, and it's asked to keep to
  that genre.
- **Turning a DJ off puts your queue back as it was**: its picks still to
  come are taken out (all of them: DJ Bridge's too), and what the queue DJs
  moved goes back where it was. Choosing another DJ does the same.
- **Sorting a playlist says what it's counting**: "211 of 458 moved (42
  already in place)", as only the tracks out of place move. Once done, it
  checks the order Plex has, and puts right anything that didn't land where
  it should.

### Fixed

- **Queue Bridge did nothing** in a big library, and Queue Echo went by
  little more than artists and years: Plex only gives the distance between
  a track and its nearest few hundred. Both now go by what Plex knows of the
  albums and artists in your queue when it doesn't say (genres and styles,
  moods, years, similar artists), and say what they did, or why nothing
  needed moving, the first time after they're turned on.
- Sorting a playlist read it 500 tracks at a time, and would have missed
  some from a server giving fewer at a time.

## 0.12.0 - 2026-10-20

### Added

- **Pictures for playlists and collections.** Unlocked, a playlist (or, for
  the server's owner, a collection) has a pencil over its artwork (on a
  computer, when the pointer's over it): upload a picture from the device,
  go back to one it had, or to the covers Plex puts together. Pictures are
  made smaller in the browser first, so only the picture goes to Plex, not
  where a photo was taken. Smart playlists, which can't be unlocked, have
  Change picture… in their menu.
- **Two DJs that only use your queue**, and add nothing to it. **Queue
  Echo** plays next whichever of your next 40 tracks sounds most like the
  one playing. **Queue Bridge**, when your next track sounds far from this
  one, first plays one from later in your queue that sits between them.
- **Wait for the model** (Settings › AI): how long to wait for the AI model
  to start answering, from 2 to 30 minutes (5 to begin with). The app says
  while the model is loading, and if the wait runs out, the model carries on
  loading, so trying again is quick. Before, after 4 minutes the app gave up,
  and Ollama stopped loading the model with it.
- **Check them on MusicBrainz** (Settings › AI, under Show missing tracks):
  each missing song and artist is looked up on musicbrainz.org. The ones it
  doesn't know, mostly ones the AI made up, are left out of the list (Show
  brings them back), and albums taken for songs are dropped. Off until you
  turn it on. Only the names are sent, by the container, never your token;
  `MUSICBRAINZ=false` takes the option away. See the security report.

### Changed

- **DJ Bridge** fits the journey to the gap: one track between two that
  sound alike, up to four when they're far apart, spread along the path
  Plex finds between them so each step is a small one. It always played
  two, from the middle of the path, so the first step could still be a big
  jump.
- **No more loops with DJ Steady**, or any DJ: none adds a song you've
  played since opening the player, and another version of a song (on a
  compilation, a live album, a remaster) counts as the same song. Versions
  sound alike, so they were always "the most similar", and Steady played
  the same few songs again and again. Steady also mixes in other artists
  where they sound as close.
- **Search for an artist** ("groove armada") and Tracks, now straight after
  Artists and above Albums, starts with their best-known tracks.
- **Fewer made-up songs in AI playlists.** The model is asked only for
  songs it's sure of, with their titles as released, never an album's, and
  for fewer rather than a guess. A suggestion that's one of the artist's
  albums is no longer looked for as a song (or listed as missing), and a
  playlist takes no more than an eighth of its tracks (at least two) from
  any one album where the library allows, so "best of" an artist isn't one
  album from start to finish. Compilations are the exception.
- The shared AI model is loaded by the container itself, once, however many
  people are waiting for it, and nobody giving up stops it.

### Fixed

- **On Proxmox, `pct exec <ID> -- update-plexamp-web` couldn't find the
  command** (nor `plexamp-web-settings`): `pct exec` doesn't look in
  `/usr/local/bin`. Both are now linked from `/usr/bin` too. A container
  installed with 0.10.0 or 0.11.0 needs
  `pct exec <ID> -- /usr/local/bin/update-plexamp-web` once.
- A wrong `PLEX_TV_URL` (a setting for tests) was printed in full in the
  start-up error, a password in it included. It's hidden now, as in every
  other address the container prints.

## 0.11.0 - 2026-10-20

### Added

- **Appears in lists the albums the song is on**: the track's own album
  first, then any other with the same song by the same artist (a
  compilation, a soundtrack, a best-of, a live album), oldest first, each
  saying what the song is called there if it's another version ("Radio
  Edit", "Extended Mix"). Another artist's song of the same name isn't
  counted. The page now starts with how many albums, playlists and
  collections it's on and in.
- With Show missing tracks on, an AI playlist where everything the model
  suggested is in the library now says so ("Nothing missing: the 8 artists
  and 12 songs it suggested are all in your library"), rather than showing
  nothing.

### Changed

- **A smart playlist of a whole library** (such as an "All Music" of every
  track) is no longer reported as too long to look through: its rules say
  every track is in it, so Appears in lists it without reading it. Other
  very long smart playlists are still left out, and the page now says why
  more plainly.

### Fixed

- A stray word "null" under AI playlists (with Show missing tracks off, or
  nothing missing). Every page the browser tests visit is now checked for
  words like this.
- The Proxmox install printed "curl: (22) The requested URL returned error:
  502" while the app was starting. Its checks are now quiet; only the
  outcome is told.

## 0.10.0 - 2026-10-20

### Added

- **Appears in.** Every track's menu (in a list, Up next or Now Playing) has
  Appears in…, which shows the playlists the track is in (and how many times,
  if more than once) and the collections it's in, its album's or its
  artist's included. Each opens with a tap. Plex can't be asked this, so
  your playlists and collections are read, then kept until they change, so
  looking again is quick. Very long smart playlists (a whole library) are
  skipped, and the page says so.
- **Sorting playlists and collections.** Unlocked for editing, a playlist has
  Sort: by artist (each artist's albums by year, in track order), track
  name, album or year, or reversed. A collection sorts the same way, as fits
  what it holds (albums by artist, album name or year; artists by name). The
  new order is saved to Plex with as few moves as possible, with progress, a
  Stop button and Undo.
- **Missing tracks from AI playlists.** With Settings › AI › Show missing
  tracks on, an AI playlist lists the songs and artists it suggested that
  your library doesn't have, and Settings › AI › Missing tracks collects
  them (how often, and for what), to download as a spreadsheet (CSV), copy
  or share. Check again takes off what's in the library now. Kept on the
  device.
- **Proxmox VE install with one command**, in the manner of the community
  helper scripts: it makes an unprivileged Debian container and installs the
  player in it (no Docker). Default settings with one key, or each one
  chosen; `plexamp-web-settings` and `update-plexamp-web` in the container.
  It installs from the `stable` branch, which CI moves to each commit that
  passed every test.
- Images are also tagged with their version (`ghcr.io/kamakazedan/plexamp-web:0.10.0`).

### Changed

- Moving tracks in a playlist or collection doesn't download Plex's answer,
  which can be the whole list.

## 0.9.1 - 2026-10-17

### Added

- **Search tags.** Press Enter (or +) and the word you typed becomes a tag
  above the search; what you type next only finds things that match every
  tag, in their name, artist, album or year. "prodigy", then "fire", finds
  The Prodigy's tracks with "fire" in them. Tap a tag to take it off;
  Backspace in an empty search takes off the last one; × clears it all.
- An AI playlist made while you're elsewhere in the app says when it's
  ready, with a button to open it.

### Changed

- **AI features show only where they can be used.** With AI turned off in
  Settings › AI (or no AI model, or a Plex account the shared model isn't
  for), the AI playlist row in Search, the AI DJ and the AI playlist page
  are gone, rather than saying they aren't available.
- **Recent searches are gone** from Search, and what they kept on each
  device is deleted.
- Settings › Experience › Player: **Show codec** and **Show rating** are
  separate settings.
- **Search all music libraries** and **Playlists from all music libraries**
  (renamed) say which libraries they mean, and only show when the server has
  more than one music library. Film and TV playlists were never shown.
- Play Together says that friends need access to the music library, shared
  with them in Plex, as well as signing in.

### Fixed

- **An AI playlist that looked stuck.** Made while you were on another tab,
  it was ready, but going back to its page showed it still being made. It
  now shows the playlist (or what went wrong), and any AI playlist page
  shows one being made.
- Genre, style, mood and decade lists finish counting, and library lists
  finish naming their filters, while you're on another page.

## 0.9.0 - 2026-10-17

### Added

- **Search within library lists.** Every list in the library (a genre, a
  decade, all albums, all artists) has a search box: in the 1990s, type
  "rock" to narrow it to rock albums from the 1990s, then "calm" for a
  mood, or words from the title. Only choices that leave something are
  offered, each with how many. The filters show as chips above the list;
  tap one to take it off.
- **A clear button for search**, as soon as there's something typed.
  Escape clears it too.
- **AI playlists: Add to queue**, and **Save to Plex** asks where: a new
  playlist (named after it), one of yours, or, for the server's owner, a
  collection.
- **Play next and Add to queue** in the menus of playlists, collections
  and artists (where mixes lead).
- Genres, styles, moods and decades say how many albums (or artists) each
  has.

### Changed

- **The shared AI model is the one you set.** With `OLLAMA_URL` set, the
  app uses only the model in `OLLAMA_MODEL` (or, if it isn't set, the first
  one installed), whatever a request asks for. Settings › AI shows its
  name, whether it's ready and a test, and turns AI on or off for the
  device; there's no list of the AI server's models, and no other servers.
  Requests now go through the container's service, which passes on chats
  only: the AI server's version and models are no longer reachable at
  `/ollama/`.
- **AI playlists keep to what you ask for.** Every request asks the model
  to stay with the artists, era, genre or mood you name, and to be creative
  within that, and the app checks. "Best of The Prodigy" is built only from
  The Prodigy's tracks, best known first, and is shorter rather than padded
  with other artists when they don't have enough. "Music like The Prodigy"
  is mostly them. An era you name holds for artists' tracks too.
- **Play Together:** Copy link, Leave and End for everyone are next to
  Invite friends, rather than at the bottom of the page.

### Fixed

- **Genres with nothing in them.** Many genres opened to "0 albums,
  Nothing here". The app followed the address Plex gives each genre, which
  can lead to artists rather than albums; it now asks for albums itself.
  Genres nothing in the library uses any more are left out.
- **When someone can't use the shared AI model, they're told why**: the
  AI playlist page says so before they try (for example, that the model is
  for people who can use the player's Plex server), and the container log
  notes the refusal. Before, it said to sign in again.

## 0.8.0 - 2026-10-16

### Added

- **Your devices share what's playing.** Signed in to the same Plex account
  and playing from the same server, your devices act like one session. Open
  the player on your phone while your computer plays, and the phone shows
  what's playing, where it's got to and Up next, with its own sound off: a
  muted speaker, and "Playing on …" where the artist was. Play, pause,
  skip, seek, volume, shuffle, repeat, changes to Up next and playing new
  music all happen on the device that's playing. **Listen here** (the muted
  speaker, or the button under the artwork) moves the music to that device
  from the same spot, and the one that was playing goes quiet and follows.
  Close the player where it was playing, or leave it paused for 10 minutes,
  and another device carries on from there. On by default: Settings ›
  Playback › Share playback with your devices turns it off for a device,
  which then plays on its own, so two devices can play at once. See
  [Your devices](docs/features.md#your-devices).

### Fixed

- **Playlist pictures.** A picture set for a playlist in Plex didn't show
  (since 0.1.0): the app always used the mosaic Plex makes from the
  playlist's tracks. It now shows your picture wherever the playlist
  appears, and the mosaic for playlists without one.

### Changed

- In track lists, a track's rating is now to the left of its length.

## 0.7.0 - 2026-10-16

### Added

- **A Playlists tab**, in place of Library: all your music playlists, with
  ❤️ Tracks first.
- **Browsing the library from Search**: artists, albums, tracks,
  compilations, soundtracks, collections, genres, styles, moods and decades,
  as tiles with their counts, above Most played and Explore.
- **Ratings in track lists**: with a rating system on (Settings ›
  Experience), every track in an album, playlist, collection, artist page,
  search result or list can be rated right there: tap a star (tap it again
  to clear it), or thumbs up or down. They match the player's rating. On
  narrow phones a track's time makes way for them. Settings › Experience ›
  Ratings in track lists turns them off.
- **❤️ Tracks**: tracks you give five stars or a thumbs up go in your
  ❤️ Tracks playlist, and come out if they lose that rating, as in
  Plexamp. If there isn't one, it's made. If yours is Plexamp's own (a
  smart playlist), Plex keeps it up to date from your ratings itself.
  Settings › Experience › Keep ❤️ Tracks up to date.
- **A reminder about the lock**: a playlist (and, for the server's owner, a
  collection) points out its lock until you've used it, and a track's menu
  there has **Edit playlist**, which unlocks it.

### Fixed

- **Local connections.** With an `https://` `PLEX_SERVER_URL` (for a
  server that requires secure connections), the container couldn't check
  the server: Plex's certificate is for its `plex.direct` name, not its
  address (`ERR_TLS_CERT_ALTNAME_INVALID` in the log). It now accepts a
  valid Plex certificate there, so sign-in checks for the shared AI model
  and Play on work. A self-signed certificate is still refused, and the
  log says why.
- When the browser can't use the server's local address (often because the
  router won't look up `plex.direct` addresses that point into the home
  network, or Plex runs in Docker), the app went out through the internet
  or Plex's relay, even with `PLEX_SERVER_URL` set. It now goes through the
  container's proxy, which reaches the server on your network, before a
  remote address, and moves to it by itself if it was using a remote
  address or the relay.
- Debug mode's start-up checks no longer say an `https://` Plex server
  can't be reached, or that plex.tv answered "HTTP 400".

### Changed

- Smart crossfade says, in Settings › Playback and the README, that it
  needs Plex's loudness analysis (Settings › Library › Analyze audio tracks
  for loudness, in Plex). Sonic analysis isn't needed for it.

## 0.6.0 - 2026-10-16

### Added

- **Edit playlists**, with a lock so nothing changes by accident. Playlists
  open locked, as before. Tap the padlock at the top to unlock one: drag
  tracks by their handles to reorder them, or take them out with the −
  button, and Undo puts a track back. Unlocked, a track's menu also has
  **Move to top** and **Move to bottom**, and the playlist's menu has
  **Rename** and **Delete**. Every change is saved to Plex straight away.
  Taking a track out of a playlist leaves it in your library. **Done**, or
  leaving the page, locks the playlist again. Smart playlists follow their
  rules in Plex, so they can't be edited.
- **Add to playlist…** on tracks, albums, artists, playlists and
  collections, and **Save as a playlist…** in the ⋯ menu next to Up next.
  **New playlist…** at the top of the list makes one. Tracks already in the
  playlist aren't added again.
- **Edit collections, for the server's admin**: the same lock and editing as
  playlists, and **Add to collection…** on tracks, albums, artists,
  playlists and Up next. Collections belong to the library, which everyone
  you share it with sees, so only the server's owner gets these options.
  For everyone else collections stay play-only. A collection holds one kind
  of item (artists, albums or tracks), so you're offered collections of the
  matching kind, and adding a playlist or the queue adds its tracks.
- **Move to top** in the menu of a track in Up next, so it plays next.
- **Play on**: the cast button next to Repeat (and in the desktop player
  bar) plays on another Plex player on your network, such as Plexamp on a
  Raspberry Pi, with this app as its remote. Play, pause, skip, seek,
  volume and changes to Up next go to that player, and the app follows what
  it plays, even after a reload. **This device** brings the music back,
  from where it got to. It's for players signed in to your own Plex
  account; with `PLEX_SERVER_URL` set, it's for the server's owner. Set
  `CASTING=false` to turn it off.
- **AirPlay or Cast…** in the same list, where the browser has its own
  speaker picker (AirPlay in Safari, Google Cast in Chrome on Android).
- **Volume**: a percentage shows while you drag the slider, with marks at
  25, 50 and 75% that it settles on, and the speaker icon loses a wave
  below 75, 50 and 25%, as in Plexamp.
- A menu on artist pages: play, shuffle, artist radio, add to a playlist.

Alexa speakers can't be added to Play on: Amazon only lets its approved
music services play on them, so no app can, Plexamp included. Pairing the
speaker with your phone or computer over Bluetooth works, and the Play on
list says so.

### Changed

- **Security**: if your Plex server lets this container in without signing
  in (Plex's "List of IP addresses and networks that are allowed without
  auth"), only the server's owner now gets through the `/pms/` proxy. Plex
  accepts any token from such a network and can treat its requests as the
  owner's, so friends using the proxy could have seen the owner's view of
  the server and made changes (a new playlist, say) as the owner. The
  container's log says how to fix the Plex setting, after which friends get
  through again.

## 0.5.0 - 2026-10-15

### Added

- **Crossfade** in Settings › Playback, like Plexamp's sweet fades. **Smart**
  (the default) fades into the next track where the music actually ends,
  found from your server's loudness analysis, so silence at the end of a
  track, or before the next one's music starts, no longer leaves a gap.
  Tracks that follow each other on an album play gaplessly instead.
  **Always** fades between every track, at the very end of each one. The
  length can be set from 2 to 12 seconds (5 by default). As in Plexamp, the
  next track takes over once the fade is done, so its time starts a few
  seconds in. Pausing during a fade pauses both tracks; Next goes straight
  to the next one. Safari on iPhone and iPad doesn't let pages fade audio,
  so there tracks change where the music ends, without a fade.
- **Shuffle** button next to Play on album, playlist, collection and mix
  cards, so there's no need to open them to shuffle.
- This changelog, linked from Settings › About.

### Changed

- **Back stays within the tab you're in.** Each tab keeps its own history:
  Back (the page's arrow, the browser's or Android's) goes to the previous
  page in that tab, and switching tabs returns to where you left each one.
  Back from a tab's first page goes to Home. Tapping the tab you're in goes
  back to its first page.
- The Play button on cards sits in the middle of the artwork, with Shuffle
  beside it.
- Gapless playback starts the next track a moment before the current one
  ends, timed precisely instead of waiting for the browser to report the
  end, which closes the short gap that was still there between tracks.
- Artwork can be kept by the browser for a day, so pages you go back to
  show their pictures without fetching them again.

### Fixed

- **High memory use** after browsing for a while (one report: 6 GB in
  Firefox). Found and fixed:
  - Leaving a long list (all tracks, a big playlist) while its next part was
    loading made it load the rest of the library in the background, into a
    page nobody was looking at. It now stops.
  - Long lists keep artwork only for what's near the screen and load it
    again as you scroll back, so scrolling through thousands of albums
    doesn't keep thousands of pictures in memory.
  - Recent pages are kept so Back is instant. They now let go of their
    pictures while you're elsewhere, pages you can no longer go back to are
    let go, and beyond the last few, kept pages are limited in size.
  - The play queue (up to 1,500 tracks) was saved every five seconds while
    playing; now only the position is, and the queue when it changes.
  - Details the app looks up from your server (a Guest DJ looks up a lot)
    are kept up to a limit.
  - Converted streams keep 30 seconds of what's already played, not all of it.
  - The "playing" bars in track lists animate without laying the page out
    again on every frame, and are only added to the row that's playing.

## 0.4.0 - 2026-10-15

### Added

- **Play Together**: invite Plex friends and listen in sync (play, pause,
  seek, skip and track changes), with one shared queue anyone in the session
  can add to or remove from. A small service in the container keeps each
  session; players long-poll over plain HTTP, so it works without
  WebSockets.
- **Settings › Experience**, modelled on Plexamp: Appearance, Player and
  Home screen pages, grid and font size, rating system, codec and
  popular-track badges, preview buttons, library scope for search and
  playlists, 1-tap playback, desktop integration and the player's name.
- **Home screen editor** for each library: drag sections into order, show or
  hide them, and choose time periods. New sections include **Collections**
  and **Stations**.
- **Debug mode** (`DEBUG=true`): start-up settings and connection checks, a
  redacted access log, proxy errors and problems from browsers, all in the
  container log.
- A disclaimer and a security report in the README.

### Fixed

- Security review: no tokens in the container log, the `/pms/` proxy
  refuses requests without a token and protects servers that let the
  container's network in without signing in, hls.js is bundled and pinned,
  links can only open library listings, server colours and artwork
  addresses are checked, secrets are cleared on sign-out and hidden in
  start-up messages. Details in the README's security report.

## 0.3.0 - 2026-10-15

### Added

- **Live updates**: new music, playlist changes and ratings from other Plex
  apps appear without reloading. A WebSocket is tried first, then Plex's
  event stream, then a check every minute; networks that block WebSockets
  are remembered.
- `DISABLE_WEBSOCKETS=true` for the container, or **Without WebSockets** for
  one device in Settings › Connection, which also shows the route in use.
- **AI playlists** with [Ollama](https://ollama.com): describe a playlist and
  a model builds it from your library, to play, shuffle or save to Plex.
- **Guest DJ** in Now Playing: six rule-based DJs, and an AI DJ that picks
  each next track and introduces it.
- A shared model for everyone (`OLLAMA_URL`, `OLLAMA_MODEL`,
  `OLLAMA_API_KEY`, `OLLAMA_AUTH`) through the container, or each device's
  own Ollama in Settings › AI.

### Fixed

- A late-starting Ollama no longer stops nginx from starting, and the
  container starts on hosts with IPv6 turned off.

## 0.2.0 - 2026-10-15

### Changed

- **Now Playing** follows the Plexamp layout: a grab handle to close, large
  rounded artwork, a waveform seek bar drawn from Plex's loudness analysis,
  format, rating and sample rate in one row, and a toolbar with Up next,
  similar tracks, shuffle, repeat and a new sleep timer. Up next slides over
  the player on phones and sits beside it on desktop.
- Ratings save to Plex.

## 0.1.0 - 2026-10-15

### Added

- The first version: a Plexamp-style web player for Plex music libraries.
- Sign in with Plex, or with a server address and token; servers are found
  and the best connection (local, remote or relay) is picked, with automatic
  reconnects.
- Home, Library, Search and Settings, with album, artist, playlist,
  collection, genre and top-list pages.
- A player with a queue, shuffle and repeat, gapless playback, conversion by
  the server for formats the browser can't play, lock-screen and media-key
  controls, and play reporting to Plex.
- Album-colour backgrounds from Plex's artwork colours.
- A small container (nginx) with an optional proxy to your Plex server
  (`PLEX_SERVER_URL`), a Compose file, and images built for amd64 and arm64.

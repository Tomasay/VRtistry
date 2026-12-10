# Home page: tilt to look around the hero video (shelved)

On a portrait phone the hero video on `/home` is cropped to roughly a third of its width.
For a few hours on 2026-12-10 the page let you tilt the phone left and right to slide that
crop and see more of the picture. Thomas tried it, was not sure he liked it, and it was
taken out the same day. This is what it was and how to try it again.

## Bringing it back

The whole feature is one commit, `ce33852` ("Home: tilt a phone to look around the hero
video"). It is still in history; the commit after this note was written reverts it.

```
git cherry-pick ce33852
```

That restores four things:

| File | What comes back |
| --- | --- |
| `assets/home/main.js` | The tilt block (about 90 lines, between the hero video controls and the `data-autoplay` clips) |
| `assets/home/styles.css` | `.hero__video--pan` and `.chip[hidden]` |
| `assets/home/index.html` | A third corner button, `data-tilt-ask`, hidden unless an iPhone needs to be asked |
| `assets/privacy/index.html` | An "On our home page" paragraph and a new Effective date |

The privacy page is the part most likely to conflict, because its Effective line changes
with every policy edit. Take whichever date is newest and keep the paragraph: the policy
must mention the motion sensor for as long as the page reads it.

## How it worked

- Only on a touch device held in portrait, and never with reduced motion turned on.
  Desktop and landscape keep the plain `object-fit: cover` crop.
- While active, the video stops being cropped by `object-position`. It is laid out at its
  full width (`height * 16 / 9`) and slid with `transform: translate3d(...)`.
- The reading is `deviceorientation` gamma (left/right tilt). The first reading is taken
  as "level", so it works however the phone is held when the page opens.
- Movement is eased toward the target every frame and stops when the hero scrolls out of
  view.

## The dials

All at the top of the tilt block in `main.js`.

| Constant | Was | Meaning |
| --- | --- | --- |
| `REST` | `0.36` | Where the crop sits with the phone level, as a fraction of the hidden width. `0.36` matches the non-tilt crop, so nothing jumps when tilt starts. |
| `REACH` | `0.16` | How far it travels each way. On a 390 px wide phone this was about 160 px each way. Above roughly `0.25` the phone on the right of the footage starts sliding into view. |
| `FULL_TILT` | `18` | Degrees of tilt for full travel. Larger is calmer. |
| `EASE_MS` | `140` | How quickly it catches up. Larger is floatier. |

Direction is the sign on the `target = -…` line in `onTilt`. As shipped, turning the
phone's right edge away from you showed more of the left of the picture.

## What was never tested

Everything below was only checked with simulated tilt in desktop Chrome
(`DeviceOrientation.setDeviceOrientationOverride` over the DevTools protocol).

- How it feels in a hand, on any real phone.
- Whether the direction is the natural one.
- The iPhone path. Safari reports no tilt until the visitor allows it, and will only ask
  after a tap. The page showed a small tilt button beside pause and sound, and also asked
  on a tap anywhere on the video. None of that ran on an iPhone.
- One simulated screenshot came out nearly black at the moment tilt switched on. Nine
  more around the same moment were normal, so it was probably the capture, but a flash on
  a real device was not ruled out.

## Traps

- **The sensor needs HTTPS.** A phone pointed at the local preview server gets no
  readings, so the only place to try it on a device is the live site (or a tunnel).
- **Chrome also has `DeviceOrientationEvent.requestPermission`** and grants it without
  asking. "The function exists" does not mean "this is an iPhone". The code calls it once
  with no tap and only shows the button if that call is refused.
- **Privacy policy.** Reading the motion sensor has to be stated on `/privacy` in the
  same push, even though the reading never leaves the phone.

## If tilt itself is the problem

Other ways to show more of the cropped picture, none built:

- A slow automatic drift from side to side, no sensor and no permission prompt.
- Tie the crop to scroll position, so it slides as the hero scrolls away.
- A separate, tighter cut of the footage for portrait screens.

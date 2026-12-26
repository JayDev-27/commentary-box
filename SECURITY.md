# Security

## Supported version

Only the latest `main`, which is what runs on the [live site](https://commentary-box-uvpy.onrender.com).

## Report a problem

Please do not put the details of a security problem in a public issue.

Open an [issue](https://github.com/JayDev-27/commentary-box/issues/new) titled "Security: private contact, please" with no details in it. A maintainer will reply with a private way to send them. Include what you found, how to repeat it and what someone could do with it.

We are a team of two, so we cannot promise a response time. Please give us a chance to fix the problem before you write about it.

## What matters most here

- **Keys.** The Sarvam keys live only in `.env` on a developer's computer and in the host's settings. If you ever see one in this repository, on the site or in a log, tell us.
- **Camera video.** It is processed in the browser and must never leave the device.
- **What people send.** Speech, workout plans, squat measurements and call details go through our server to Sarvam. The training diary stays on the device.
- **The daily limits.** A way around them would let a stranger spend our Sarvam credits.

Problems in Sarvam's own services should go to Sarvam.

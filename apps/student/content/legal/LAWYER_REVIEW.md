# For the lawyer

This file is not shown to students. It lists wording and product rules in the legal pages that need a lawyer's review before launch, so they are not forgotten. Remove an item once it has been reviewed and the page's version bumped (`packages/shared/src/legal.ts`).

## Terms: who Kupeed matches (added 2026-11-16)

Section 1 of `terms.md` now says: *"Kupeed currently matches women and men. When you set up your profile you choose whether you are a woman or a man, and you are shown to, and can match with, people of the other gender. You cannot change this yourself after setup. Contact support if it needs correcting."*

Please review:

- whether gender-based matching needs anything more in the Terms or the Privacy Policy (for example how gender is described, and what we collect: the app asks only "woman or man" and keeps no preference or orientation data);
- the same line appears in the landing-page FAQ and as helper text on the setup gender step, so any change should be made in all three (`packages/shared/src/landing-copy.ts`, `packages/shared/src/copy.ts`, `terms.md`);
- the Terms version has not been bumped. When this wording is final, bump `LEGAL_VERSIONS.terms` and add a line to `copy.legal.changes`, so students see the "We've updated our terms" screen.

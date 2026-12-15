// Lets the unit tests load src/*.js as they are: React, React Native, device storage and the data layer are swapped
// for small stand-ins (tests-web/unit/stubs). Run: node --import ./tests-web/unit/register.mjs --test tests-web/unit/
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);

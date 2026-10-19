# Usability test protocol

Status: **written, not run yet.** No participant has taken this test. The numbers go in
`docs/usability/results.md` (copy the template at the end of this file) only after real sessions; until
then the report must not quote any usability figure.

## 1. Goal and questions

All testing so far is automated (backend, website and app tests) or done by helper agents. This test asks
real first-time users, in their own language, whether the core flows make sense to them:

1. Can a first-time buyer check a store **before paying** and say what the page tells them (facts, not a
   verdict)?
2. Is filing a claim with a masked screenshot understandable, and does the person see what will be public?
3. Can a store answer a claim with proof without help?
4. Are sign-up and a Marché order (paid at delivery) quick enough?

## 2. Participants

- **5 to 8 people**, recruited from the author's circle: students, a relative who buys on Facebook or
  Instagram, and **one small online seller**.
- Language: each person uses the platform in **French or Arabic** (their choice, Derja spoken freely).
- Device: **half on the phone app** (APK or Expo Go on their phone or the test phone), **half on the
  website** (laptop, Chrome).
- Never paid with personal data, never asked for their real phone number, name or accounts. Each person is
  `P1`…`P8` in every note.

| Id | Profile (no name) | Language | Device | Buys online (never / sometimes / often) | Sells online |
|---|---|---|---|---|---|
| P1 | | | | | |

## 3. Setting

- The **demo world only**: run the seed (`docs/demo-script.md`, "Before the demo"), API + worker + website
  (and the app for phone participants). Demo tools stay on.
- Accounts: the demo personas of `backend/app/demo/personas.py`. A participant never types a real number:
  the facilitator gives the demo number and reads the code from the demo tools.
- Before T5, the facilitator prepares one claim the store must answer (section 5, T5 setup).
- One facilitator reads the tasks and keeps time; an optional second person takes notes. The screen may be
  recorded **without the face and without the voice** only if the person ticks the box in the consent.
- Think-aloud: the person says what they look for and what they expect. The facilitator does not help;
  after 2 minutes stuck on one step, a single hint is allowed and the task counts as "with help".

## 4. Consent (read aloud, then signed or ticked; no name is kept with the answers)

**Français**

> Merci de participer. Nous testons une application, pas vous : si quelque chose est difficile, c'est
> l'application qu'il faut améliorer. La séance dure environ 30 minutes. Vous ferez cinq petites tâches
> dans un monde de démonstration : les boutiques, les personnes et les numéros sont inventés ; vous
> n'utiliserez ni votre numéro, ni vos comptes, ni votre argent. Nous notons le temps de chaque tâche, si
> elle a réussi, les erreurs, vos réponses à un questionnaire de 10 questions et vos remarques, sans votre
> nom : vous êtes « P » suivi d'un numéro. Rien de ce que vous dites n'est publié avec votre nom. Vous pouvez
> arrêter à tout moment sans donner de raison, et demander que vos réponses soient supprimées. Les notes
> sont supprimées après la soutenance du projet.
> ☐ J'accepte de participer. ☐ J'accepte que l'écran soit filmé (sans visage ni voix).

**العربية**

> شكرًا على مشاركتك. نحن نختبر التطبيق وليس أنت: إذا كان شيء صعبًا فالتطبيق هو الذي يجب تحسينه. تدوم
> الجلسة حوالي 30 دقيقة. ستقوم بخمس مهام قصيرة في عالم تجريبي: المتاجر والأشخاص والأرقام كلها مختلَقة؛
> لن تستعمل رقمك ولا حساباتك ولا مالك. نسجّل مدة كل مهمة، وهل نجحت، والأخطاء، وأجوبتك عن استبيان من
> 10 أسئلة، وملاحظاتك، دون اسمك: أنت «P» متبوعًا برقم. لا يُنشر أي شيء تقوله باسمك. يمكنك التوقف في أي
> وقت دون ذكر السبب، وطلب حذف أجوبتك. تُحذف الملاحظات بعد مناقشة المشروع.
> ☐ أوافق على المشاركة. ☐ أوافق على تصوير الشاشة (دون الوجه أو الصوت).

**English** (for the report's appendix)

> Thank you for taking part. We are testing an application, not you: if something is hard, the application
> must improve. The session takes about 30 minutes. You will do five short tasks in a demonstration world:
> the stores, people and numbers are invented; you will not use your number, your accounts or your money.
> We note each task's time, whether it succeeded, the errors, your answers to a 10-question questionnaire
> and your remarks, without your name: you are "P" followed by a number. Nothing you say is published with
> your name. You may stop at any time without a reason and ask for your answers to be deleted. The notes are
> deleted after the project's defence.
> ☐ I agree to take part. ☐ I agree to the screen being recorded (no face, no voice).

## 5. The five tasks

Read the scenario exactly as written (in the person's language), start the timer when you finish reading,
stop it when the success rule is met or the time limit is reached.

**Measures for every task**
- **Success**: `yes` (rule met alone), `help` (rule met after the one hint), `no` (not met in time, or the
  person gives up).
- **Time on task** in seconds (time limit if `no`).
- **Errors**: each wrong turn (a click or tap that leaves the task's path and needs a way back) and each
  error message shown by a form. Count them; note the screen.
- **Remark**: one sentence of what the person said or showed (no name).

### T1. Sign up
- **Scenario**: "You want to use TrustLinkTN. Create your account with this number." (the facilitator gives
  a free demo number, e.g. `21 840 221`, and reads the SMS code from the demo tools when asked.)
- **Start**: website `/sign-up` or the app's sign-up screen, signed out.
- **Success rule**: the account exists and the person reaches the home page (`/home`) or the app's home tab.
- **Time limit**: 4 minutes.
- **Watch**: the order "number → code → form", the nickname rule, the password field, the optional e-mail.

### T2. Check a store link before paying
- **Scenario**: "A friend sent you this shop on TikTok: `tiktok.com/@bestdeals.tn.demo`. Before paying, check
  it on TrustLinkTN and tell me in your words what you found."
- **Start**: signed in as `buyer_amira` (22 510 101), on the home page.
- **Success rule**: the person opens the store's answer (Vérifier / the scan box) **and** says at least two
  facts it shows (for example the evidence state of its disputes, how many disputes were checked by a
  moderator, how old the page is), without calling the store a name.
- **Time limit**: 2 minutes.
- **Watch**: whether the person reads the tier as facts about evidence or as a verdict.

### T3. File a claim with one masked screenshot
- **Scenario**: "You paid 89 DT to this store and received nothing. File a complaint with the screenshot of
  your conversation; before sending, check what other people will see."
- **Start**: signed in as `buyer_amira`; the files of `data/demo-live/` (written by the seed) are on the
  device; the facilitator gives the link of the cheat sheet's "live claim" line.
- **Success rule**: the claim is sent with the chat screenshot, **and** before sending the person looked at
  the public preview ("Sera masqué au public" / the public card) and can say that the names and numbers
  are hidden there.
- **Time limit**: 6 minutes.
- **Watch**: the "a photo is needed" rule, the masked preview, the type (optional), the amount and date.

### T4. Order on the Marché
- **Scenario**: "Buy one product from the store Dar Rayhana on the Marché, delivered to Sfax, paid at
  delivery."
- **Start**: signed in as `buyer_amira`, on `/market` (or the app's Marché).
- **Success rule**: an order exists in "Mes commandes" (`/orders`) for a Dar Rayhana product, paid at
  delivery, delivered to Sfax.
- **Time limit**: 4 minutes.
- **Watch**: the product window, options, the basket per store, the ordering page that opens in a new tab,
  the total for the delivery person.

### T5. Answer a claim as a store
- **Setup (facilitator, before the session)**: as `buyer_salma`, file a claim against
  `https://www.instagram.com/chic.store.demo/` with one screenshot from `data/demo-live/`; as `moderator`,
  approve it (the target appears in the evidence). It now waits for Chic Store's answer.
- **Scenario**: "You run Chic Store. A buyer complains about an order. Answer her with a proof that you
  shipped it." (the facilitator puts the parcel photo `backend/app/demo/photos/colis.jpg` on the device.)
- **Start**: signed in as `chic_owner` (98 100 200), on the home page.
- **Success rule**: the store's answer is posted in the dispute thread with at least one proof file.
- **Time limit**: 5 minutes.
- **Watch**: finding the dispute ("À vous", Mes litiges), the reply window, the evidence upload, the deadline.

## 6. After the tasks: the SUS questionnaire

The System Usability Scale (Brooke, 1996): 10 statements, each answered from 1 (strongly disagree) to 5
(strongly agree). Read in the person's language.

| # | English | Français | العربية |
|---|---|---|---|
| 1 | I think that I would like to use this system frequently. | Je pense que j'aimerais utiliser ce système souvent. | أعتقد أنني سأرغب في استعمال هذا النظام كثيرًا. |
| 2 | I found the system unnecessarily complex. | J'ai trouvé ce système inutilement compliqué. | وجدت هذا النظام معقّدًا دون داعٍ. |
| 3 | I thought the system was easy to use. | J'ai trouvé ce système facile à utiliser. | وجدت هذا النظام سهل الاستعمال. |
| 4 | I think that I would need the support of a technical person to be able to use this system. | Je pense que j'aurais besoin de l'aide d'un technicien pour utiliser ce système. | أعتقد أنني سأحتاج مساعدة شخص تقني لأستعمل هذا النظام. |
| 5 | I found the various functions in this system were well integrated. | J'ai trouvé que les différentes fonctions de ce système étaient bien intégrées. | وجدت أن وظائف هذا النظام متكاملة جيدًا. |
| 6 | I thought there was too much inconsistency in this system. | J'ai trouvé qu'il y avait trop d'incohérences dans ce système. | وجدت أن في هذا النظام تناقضات كثيرة. |
| 7 | I would imagine that most people would learn to use this system very quickly. | J'imagine que la plupart des gens apprendraient très vite à utiliser ce système. | أتصوّر أن أغلب الناس سيتعلّمون استعمال هذا النظام بسرعة كبيرة. |
| 8 | I found the system very cumbersome to use. | J'ai trouvé ce système très lourd à utiliser. | وجدت استعمال هذا النظام مرهقًا جدًا. |
| 9 | I felt very confident using the system. | Je me suis senti(e) très en confiance en utilisant ce système. | شعرت بثقة كبيرة وأنا أستعمل هذا النظام. |
| 10 | I needed to learn a lot of things before I could get going with this system. | J'ai dû apprendre beaucoup de choses avant de pouvoir utiliser ce système. | احتجت أن أتعلّم أشياء كثيرة قبل أن أبدأ استعمال هذا النظام. |

**Score**: for the odd statements (1, 3, 5, 7, 9) take `answer − 1`; for the even ones (2, 4, 6, 8, 10) take
`5 − answer`; add the ten numbers and multiply by 2.5. The score goes from 0 to 100; 68 is the usual
average of published studies.

Then two open questions: "What was the hardest moment?" and "What would make you trust a store's page?"

## 7. Analysis

- Per task: success rate (`yes` / all, and `yes + help` / all), median and range of time, total errors,
  the screens where errors happened.
- SUS: each person's score, the mean and the range; split by device (app / website) and language when there
  are at least 2 people in a group (otherwise only list them).
- Problems: each observed problem with the number of people who met it and a severity (3 = blocks the task,
  2 = slows or needs the hint, 1 = remark).
- **Fix only the top 3 problems** (most people × highest severity), then **re-test only the tasks they
  touch** with 2 to 3 people (new or the same). Everything else goes to the report's future work.

## 8. Results template (copy to `docs/usability/results.md` after the sessions)

```
# Usability test results

Sessions: <dates>, <n> participants (<n web> website, <n app> app; <n fr> French, <n ar> Arabic).
Protocol: docs/usability/protocol.md (unchanged / changed: <what>).

## Per participant and task
| Id | Device | Lang | T1 success / s / err | T2 | T3 | T4 | T5 | SUS |
|---|---|---|---|---|---|---|---|---|
| P1 | | | | | | | | |

## Per task
| Task | Success (yes) | Success (yes + help) | Median time (s) | Range (s) | Errors | Where |
|---|---|---|---|---|---|---|
| T1 Sign up | / | / | | | | |
| T2 Check a store | / | / | | | | |
| T3 File a claim | / | / | | | | |
| T4 Order on the Marché | / | / | | | | |
| T5 Answer as a store | / | / | | | | |

## SUS
Mean <x> (range <min>-<max>); website <x>, app <x>.

## Problems found
| # | Problem (screen) | People | Severity | Fixed? | Re-test |
|---|---|---|---|---|---|

## Top 3 fixes and re-test
1. <problem> → <change> (commit <sha>) → re-test <task>: <result>

## Quotes (no names)
- P<n>: "..."
```

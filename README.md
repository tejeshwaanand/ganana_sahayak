# Ganana Sahayak (गणना सहायक)

**Occupation coding for Census 2027, in 22 Indian languages and English.**
Built for the BharatGen Embeddathon 2026 using Param 2 Embedding as the only AI model.

Team: Tejeshwa Anand

**Live demo:** [LIVE_DEMO_URL](https://ganana-sahayak-nmn6.vercel.app/)
The example answers, the spot check answers and the test answers work without a key. New answers need a working Param API key.

**Presentation:** [Ganana_Sahayak.pptx](Ganana_Sahayak.pptx)

---

## 1. The problem

Census 2027 is India's first digital census. In the Population Enumeration of February 2027, every person is asked what work they do. People answer in their own words and their own language:

| Answer as given | Language |
| --- | --- |
| खेत में मजदूरी | Hindi |
| தையல் வேலை | Tamil |
| বিড়ি বাঁধি | Bengali |
| zomato delivery | Hinglish |

Words cannot be counted. Before any table on workers can be published, each answer has to be turned into a standard code from the National Classification of Occupations 2015 (NCO 2015), a list of about 3,600 occupations written in formal English. For more than a billion people, answering in 22 languages, that is a very large amount of manual coding.

## 2. What Ganana Sahayak does

Type an answer exactly as the person gave it. The tool returns:

1. **The top 3 occupation families** (four digit NCO 2015 codes) with their official names
2. **The evidence** for each: which official title or everyday name it matched, and how closely
3. **A decision**: auto accept, needs review, or no match
4. **A flag for answers that are not an occupation**: housewife, student, retired, unemployed

It has three screens:

| Screen | For whom | What it does |
| --- | --- | --- |
| One answer | Enumerator at the door, citizen filling the form online | Codes a single answer. An optional "class of worker" choice settles close calls |
| Bulk coding | Census coding office | Paste or upload thousands of answers. Auto accepted answers are done. The rest go to a review queue where a person picks from the top 3 in one click, or confirms a whole group at once. A caution slider shows live how automation trades against human review. Export the final coded CSV |
| About and accuracy | Anyone | Shows the index size and the latest evaluation results |

The tool only finds and shows entries from the official list. It never writes new text.

### Who it is for

1. **Census enumerators and citizens** using the self enumeration portal, who get a code suggestion while entering the answer.
2. **Census coding offices** under the Registrar General of India, who can code answers in bulk and send only the doubtful ones to human coders.
3. **Other national surveys and databases** that record occupation as free text, such as the Periodic Labour Force Survey, the e Shram portal for unorganised workers, and skilling and employment exchanges.

### Languages tested on

Hindi, Marathi, Tamil, Bengali, Gujarati, Telugu, Kannada, Punjabi, Odia, Malayalam, English, and Hinglish (Hindi in Roman script). Kannada, Punjabi, Odia and Malayalam have no names in the index, so their results come from cross language matching alone.

## 3. The only AI model, and every call made to it

**Param 2 Embedding (`param2-embedding`) is the only AI model in this product.** There is no LLM, no other embedding model, no reranker and no fine tuned model.

Every call goes through one function, `embedTexts` in `server/src/embed.js`, which sends a POST request to the `/v1/embeddings` endpoint with the body `{"model": "param2-embedding", "input": [...]}`.

| # | Where | File | When it happens | What is sent | How many |
| --- | --- | --- | --- | --- | --- |
| 1 | Index build | `server/src/buildIndex.js` | Once, when `npm run index` is run | Each index entry: an official NCO title or an everyday name | 5,499 texts in batches of 32, about 172 requests. Later builds only send texts that are new |
| 2 | Coding an answer | `server/src/server.js` | Each time a user codes an answer (one at a time or in bulk) | The answer text | One embedding per answer. Bulk answers go in batches of 32 |
| 3 | Evaluation | `server/src/evaluate.js` | When `npm run evaluate` is run | Each test answer | 178 texts, 6 requests, sent once and then cached |

Everything else is ordinary arithmetic and rules, with no model involved:

| Step | File | What it is |
| --- | --- | --- |
| Similarity search | `server/src/search.js` | Cosine similarity between the answer vector and every index vector |
| Neighbour vote | `server/src/search.js` | Adds a small bonus to families backed by several of the nearest entries |
| Class of worker tie breaker | `server/src/search.js` | A fixed rule that nudges scores when the class of worker is known |
| Auto accept decision | `server/src/search.js` | Two thresholds on the score and on the gap to the second choice |
| Settings search | `server/src/tune.js` | Tries scoring settings using cached vectors only |
| Keyword baseline | `server/src/keywordBaseline.js` | Plain word matching on the same index, for comparison with the embedding |
| Demo cache | `server/src/makeDemoCache.js` | Copies already cached vectors of the example and test answers into a small file |
| Offline test mode | `server/src/mockEmbed.js` | Character trigram hashing, used only to test the plumbing without a key (`EMBED_MODE=mock`). Not a model, and never used in the product or the evaluation |

All vectors are cached in `server/store/cache.json`, so a text is never sent to the model twice.

## 4. How it works

1. **Build the index (once).** Three kinds of text are embedded and saved:
   * 3,445 official NCO 2015 occupation titles
   * 142 family titles
   * 1,912 everyday names in Hindi, Marathi, Tamil, Bengali, Gujarati, Telugu, English and Hinglish, such as "राजमिस्त्री", "கொத்தனார்", "raj mistri" for the bricklayer family
2. **Embed the answer.** One call to Param 2 Embedding.
3. **Compare.** Cosine similarity against all 5,499 entries.
4. **Score each family.** A family's score is its best matching entry, plus a vote from the nearest entries. Formal titles count slightly less than everyday names.
5. **Apply the class of worker rule, if given.** For example, "casual labour" raises labourer families and lowers owner families.
6. **Decide.** If the top score and its gap to the second choice clear the thresholds, the answer is auto accepted. Otherwise it goes to a human with the top 3 suggestions.

### The two numbers behind every decision

**Score** of a family, between about 0 and 1.2:

```
score = best cosine similarity between the answer and any index entry of that family
        (minus 0.02 if that entry is a formal NCO title)
      + 0.2 x the family's share among the 10 nearest index entries
      + 0.05 or minus 0.05 if a class of worker is given and the rule applies
```

A score of 1.2 means the answer matched an everyday name exactly (similarity 1.0) and all 10 nearest entries belong to the same family (vote 0.2).

**Margin** = score of the first family minus score of the second family. A large margin means there is no close rival.

An answer is auto accepted when `score >= autoScore` and `margin >= autoMargin`. `npm run evaluate` chooses these two thresholds: it tries every combination, keeps those where at least 95% of the accepted test answers are right, and picks the one that accepts the most. The values in use are `autoScore 0.2` and `autoMargin 0.06`, saved in `server/store/thresholds.json`. In practice the margin does the work.

| Answer | Score | Margin | Decision |
| --- | --- | --- | --- |
| mochi | 1.07 | 0.254 | Auto accept: exact name, no rival |
| lic agent | 1.029 | 0.193 | Auto accept |
| chor | 0.875 | 0.052 | Needs review: margin too small |
| college | 0.997 | 0.049 | Needs review: student and teacher are both close |

### Grouping: from 5,499 entries to one family

NCO 2015 codes are built in levels, and the tool works at the fourth:

| Level | Digits | Example |
| --- | --- | --- |
| Division | 1 | 7 Craft and Related Trades Workers |
| Sub division | 2 | 75 |
| Group | 3 | 753 |
| **Family** | **4** | **7531 Tailors, Dress Makers, Furriers and Hatters** |
| Occupation | 8 | 7531.0100, one specific tailoring occupation |

Every index entry carries the four digit family it belongs to. The family 7531, for example, owns its family title, each of its formal occupation titles from NCO, and everyday names such as "दर्ज़ी", "தையல்காரர்", "tailor" and "silai ka kaam". When an answer comes in, all 5,499 entries are compared with it, and then the entries are grouped by family so that each of the 443 families gets one score. This is why a Tamil answer can win through a Hindi name: both names sit in the same group.

Grouping is used a second time on the Bulk coding screen. Answers are grouped by the family the tool chose, so "दर्ज़ी", "தையல் வேலை" and "I stitch clothes" appear together and a reviewer confirms the whole group with one click.

### The neighbour vote in detail

Take the 10 index entries nearest to the answer, across the whole index. Each family gets a share:

```
share = sum of similarities of this family's entries among the 10 nearest
        divided by the sum of similarities of all 10 nearest
```

The family's score gains `0.2 x share`. A family that owns all 10 nearest entries gains the full 0.2; a family that owns one stray close entry gains about 0.02. This protects against a single odd match beating a family with broad support. For example, "student" scores 1.20: an exact everyday name (1.0) plus all 10 neighbours in the student family (0.2). "mochi" scores 1.07: an exact name (1.0) plus about a third of the neighbour weight (0.07).

Why everyday names matter: official titles read like "Driver, Bus". People say "बस चलाता हूँ". The everyday names bridge that gap, and because Param 2 Embedding matches meaning across languages, a name written in Hindi also helps an answer given in Odia or Malayalam.

## 5. Setup

Requirements: Node 18 or newer, and a Param 2 Embedding API key.

```
git clone https://github.com/tejeshwaanand/ganana_sahayak.git
cd ganana_sahayak
npm run setup
cp server/.env.example server/.env
```

Open `server/.env` and paste the key:

```
PARAM_API_KEY=your_key_here
PARAM_API_URL=https://api-3cf4b59f.bharatgen.com/v1/embeddings
PARAM_MODEL=param2-embedding
EMBED_MODE=api
PORT=3001
```

Never commit `server/.env`. It is listed in `.gitignore`.

## 6. Running it

| Command | What it does | Model calls |
| --- | --- | --- |
| `npm run index` | Builds the search index from the files in `server/data` | Yes, for new texts only |
| `node server/src/tune.js` | Finds the best scoring settings | None |
| `npm run evaluate` | Measures accuracy on the test set and sets the auto accept thresholds | Only for test answers not yet cached |
| `npm run build` | Builds the React app | None |
| `npm run server` | Starts the app on http://localhost:3001 | One per answer coded |

First run, in order:

```
npm run index
node server/src/tune.js
npm run evaluate
npm run build
npm run server
```

Then open http://localhost:3001. If the port is busy, set another one in `server/.env`, for example `PORT=3002`.

For development with live reload, run `npm run server` and `npm run client` in two terminals and open http://localhost:5173.

### Hosting

The live demo runs as two Vercel projects built from this one repository:

| Project | Root Directory | Framework | Environment variables |
| --- | --- | --- | --- |
| Server | `server` | Other | `PARAM_API_KEY`, `PARAM_API_URL`, `PARAM_MODEL`, `EMBED_MODE` |
| Client | `client` | Vite | `VITE_API_URL`, set to the server's address |

`server/vercel.json` bundles the index with the server and sends every request to the Express app through `server/api/index.js`. Locally none of this is used: `VITE_API_URL` is empty and the page calls the server it was loaded from.

**Without an API key:** this repository includes the built index and the saved vectors of the example answers, the spot check answers and all test answers (`server/store/demoCache.json`). The server starts, the About screen shows the results, and those saved answers can be coded. Any other answer needs a working key, because it has to be embedded first.

## 7. Project layout

```
ganana_sahayak/
  README.md
  server/
    .env.example            settings template
    src/
      embed.js              the only code that calls the model; cache
      buildIndex.js         model call 1: builds the index
      server.js             model call 2: codes answers for the app
      evaluate.js           model call 3: measures accuracy
      search.js             similarity, neighbour vote, class rule, decision
      tune.js               scoring settings search, cached vectors only
      keywordBaseline.js    keyword search comparison, no model
      makeDemoCache.js      saves vectors of example answers for use without a key
      csv.js                CSV reading
      mockEmbed.js          offline plumbing test, not a model
      config.js             paths and settings
    api/index.js            entry point used only when hosted on Vercel
    vercel.json             hosting settings for the server
    data/
      ncoFull.csv           all NCO 2015 occupation titles
      ncoFamilyNames.csv    official names of the 437 NCO families
      ncoFamilies.csv       142 families that have everyday names
      aliases.csv           everyday names, one column per language
      testSet.csv           178 test answers with expected codes
    store/
      index.json            the built index
      scoring.json          chosen scoring settings
      thresholds.json       chosen auto accept thresholds
      evalReport.md         latest evaluation report
      keywordBaseline.md    keyword search results on the same test set
      demoCache.json        saved vectors of the example and test answers
  client/
    src/App.jsx             the React app
    src/styles.css
  Ganana_Sahayak.pptx       presentation
```

To add a language, add a column to `aliases.csv` and run `npm run index`. No code change is needed.

## 8. Evaluation

### Test set

178 answers written by hand in 12 languages, each with its expected four digit code. Real census answers are confidential, so none are used. No test answer is copied from the index; this is checked by script.

### How the evaluation works

`npm run evaluate` does the following, with no human in the loop:

1. Reads `server/data/testSet.csv`. Each row has the answer text, its language, the expected family code, and the round it was written in.
2. Embeds each answer with Param 2 Embedding (cached after the first run).
3. Runs each answer through exactly the same search and scoring the app uses.
4. Compares the suggestions with the expected code and counts:
   * **Top 1**: the first suggestion is the expected code
   * **Top 3**: the expected code is among the three suggestions
   * **Auto accept share**: the part of answers that clear both thresholds
   * **Precision**: of the auto accepted answers, the part that is right
5. Chooses the auto accept thresholds as described in section 4.
6. Runs everything a second time with the class of worker rule switched on.
7. Writes `server/store/evalReport.md` (tables and every mistake), `evalReport.json` and `thresholds.json`.

Test answers were written in **rounds**. Each round was added to the file before it was run, so its first score is a fair first sight score. Names in the index were then improved using the mistakes, which is why later scores of the same round are higher and less trustworthy.

### Final results

Model `param2-embedding`, index of 5,499 entries across 443 families: all of NCO 2015, four "not an occupation" flags and one armed forces flag.

| Language | Answers | Top 1 % | Top 3 % |
| --- | --- | --- | --- |
| **All** | **178** | **89.3** | **94.4** |
| Hindi | 26 | 92.3 | 96.2 |
| Marathi | 15 | 86.7 | 93.3 |
| Tamil | 16 | 81.3 | 93.8 |
| Bengali | 16 | 93.8 | 100 |
| Gujarati | 13 | 84.6 | 92.3 |
| Telugu | 13 | 92.3 | 100 |
| Kannada | 10 | 90 | 90 |
| Punjabi | 6 | 83.3 | 83.3 |
| Odia | 5 | 100 | 100 |
| Malayalam | 6 | 100 | 100 |
| Hinglish | 39 | 87.2 | 92.3 |
| English | 13 | 92.3 | 92.3 |

* **Top 1**: the first suggestion is the right code.
* **Top 3**: the right code is among the three suggestions.

Kannada, Punjabi, Odia and Malayalam have no everyday names in the index at all. Their scores come only from cross language matching by Param 2 Embedding.

### Auto accept

**73.6% of answers are coded with no human at 95.4% precision** (score at least 0.2, margin at least 0.06). Human coders handle only the remaining quarter, and they start from three suggestions, with the right code among them for 94% of answers.

We also tried a stricter setting. We added 26 answers that should never be coded (hobbies, nonsense, and vague answers such as "job" or "business") and made the thresholds treat accepting any of them as an error. The result:

| Setting | Thresholds | Auto accepted | Precision | Junk refused |
| --- | --- | --- | --- | --- |
| Shipped | score 0.2, margin 0.06 | 73.6% | 95.4% | Not tested by these thresholds |
| Strict (tried, not shipped) | score 0.95, margin 0.12 | 47.8% | 95.4% | 24 of 26 |

We ship the first setting because it automates far more of the real work, and in a census the answers come from an enumerator asking a specific question, not from free play. The cost is stated under Limits: an answer that is not an occupation at all can be auto accepted. Switching to the strict setting is a two number change in `server/store/thresholds.json`.

### Blind spot check by a team member

A team member who had not seen the index typed 23 answers of their own choosing: trade names in their own spelling (mochi, kumhar, lohar, sonar, badhai, rajmistry, nayi), vague answers (majdoor, college, school), hobbies and jokes (skydiving, chor), and army and navy.

| Kind of answer | Result on first run |
| --- | --- |
| 12 clear occupations | All 12 had the right family as the first suggestion |
| 7 vague or uncodable answers | Correctly sent to review |
| 4 answers | Wrongly auto accepted: skydiving, majdoori, majdoor, school |
| army, navy | No right code existed: NCO 2015 has no armed forces family |

This check led to the armed forces flag, to common spellings of trade names being added, and to the strict setting experiment described above. With the shipped thresholds, army, navy and all the trade names are coded correctly, and skydiving and majdoor are still auto accepted; with the strict thresholds they are held for review.

### The 25 spot check answers in detail

The list grew to 25 with "fauji" and "फौज से रिटायर हूँ". This is what the shipped version returns for each.

| # | Answer | First suggestion | Score | Margin | Decision | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | majdoori | 9313 Building Construction Labourers | 0.877 | 0.087 | Auto | Debatable: too vague to code |
| 2 | student | NW02 Not an occupation: student | 1.2 | 0.37 | Auto | Correct |
| 3 | college | NW02 Not an occupation: student | 0.997 | 0.049 | Review | Held back, rightly: student or teacher |
| 4 | school | NW02 Not an occupation: student | 1.056 | 0.171 | Auto | Debatable: could be a teacher |
| 5 | skydiving | 7541 Underwater Divers | 0.773 | 0.08 | Auto | **Wrong**: a hobby, coded automatically |
| 6 | army | AF01 Armed forces | 1.2 | 0.462 | Auto | Correct |
| 7 | navy | AF01 Armed forces | 1.107 | 0.27 | Auto | Correct |
| 8 | police | 5412 Police Officers | 1.116 | 0.281 | Auto | Correct |
| 9 | chor | 5414 Security Guards | 0.875 | 0.052 | Review | Held back, rightly: not an occupation |
| 10 | kabadi | 9611 Garbage and Recycling Collectors | 1.045 | 0.149 | Auto | Correct |
| 11 | nayi | 5141 Hairdressers | 1.088 | 0.243 | Auto | Correct |
| 12 | scubadiving | 7541 Underwater Divers | 0.774 | 0.041 | Review | Held back, rightly |
| 13 | bussiness women | 2635 Social Work and Counselling Professionals | 0.797 | 0.049 | Review | Held back, rightly: too vague |
| 14 | mochi | 7536 Shoemakers and Related Workers | 1.07 | 0.268 | Auto | Correct |
| 15 | kumhar | 7314 Potters and Related Workers | 1.106 | 0.236 | Auto | Correct |
| 16 | banya | 4110 General Office Clerks | 0.859 | 0.028 | Review | Held back, rightly: a community name, not a job |
| 17 | sonar | 7313 Jewellery and Precision Metal Workers | 1.108 | 0.371 | Auto | Correct |
| 18 | lohar | 7221 Blacksmiths, Hammersmiths and Forging Press Workers | 1.126 | 0.322 | Auto | Correct |
| 19 | badhai | 7115 Carpenters and Joiners | 1.045 | 0.207 | Auto | Correct |
| 20 | rajmistry | 7112 Bricklayers and Related Workers | 1.127 | 0.362 | Auto | Correct |
| 21 | majdoor | 9313 Building Construction Labourers | 0.951 | 0.077 | Auto | Debatable: too vague to code |
| 22 | painter | 7131 Painters and Related Workers | 1.102 | 0.124 | Auto | Correct |
| 23 | lic agent | 3321 Insurance Representatives | 1.029 | 0.193 | Auto | Correct |
| 24 | fauji | AF01 Armed forces | 1.05 | 0.256 | Auto | Correct |
| 25 | फौज से रिटायर हूँ | AF01 Armed forces (second: NW03 retired) | 0.912 | 0.054 | Review | Held back, rightly: both readings shown |

| Outcome | Count | Answers |
| --- | --- | --- |
| Auto accepted and correct | 15 | student, army, navy, police, kabadi, nayi, mochi, kumhar, sonar, lohar, badhai, rajmistry, painter, lic agent, fauji |
| Auto accepted but debatable | 3 | majdoori, majdoor, school |
| Auto accepted and wrong | 1 | skydiving |
| Held for review, rightly | 6 | college, chor, scubadiving, bussiness women, banya, फौज से रिटायर हूँ |

Several of the trade names are also community names; the tool treats them only as descriptions of work.

### Comparison with simple keyword search

To see what Param 2 Embedding adds, the same test answers were run against the same index with plain keyword search and no model: an answer is matched to index entries by the words they share, with rare words counting more.

```
node server/src/keywordBaseline.js
```

The full table, by language, is in [`server/store/keywordBaseline.md`](server/store/keywordBaseline.md). Compare its "All" row with the embedding results above (89.3% top 1, 94.4% top 3).

Keyword search can only work when the answer and an index entry are written in the same script and share a word. It has no way to connect "ਮੈਂ ਟਰੱਕ ਚਲਾਉਂਦਾ ਹਾਂ" with "truck driver", or "दूसरों के खेत में दिहाड़ी" with "farm labourer". The last column of that table shows how many answers share no word at all with the index; for those, keyword search returns nothing, while the embedding still finds the meaning.

### How we got here

| Step | Change | Index entries | Test answers | Top 1 % | Top 3 % | Auto accept % |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | First run: 72 common families | 1,006 | 86 | 80.2 | 91.9 | 68.6 |
| 2 | Added Gujarati and Telugu names; 34 new test answers | 1,109 | 120 | 85.8 | 93.3 | 70.8 |
| 3 | Added all of NCO 2015 | 4,554 | 120 | 82.5 | 93.3 | 67.5 |
| 4 | Added 69 more families, "not an occupation" flags, 54 new test answers | 5,357 | 174 | 76.4 | 92.5 | 32.2 |
| 5 | Neighbour vote scoring | 5,357 | 174 | 81.0 | 94.3 | 62.6 |
| 6 | Names for the error patterns found in step 5 | 5,450 | 174 | 88.5 | 94.8 | 73.6 |
| 7 | Armed forces flag and common spellings of trade names | 5,499 | 178 | 89.3 | 94.4 | 73.6 |

Step 3 shows the cost of covering everything: going from 72 possible codes to all of NCO lowered top 1 by 3 points and left top 3 unchanged. Step 4 shows how hard unseen answers are. Step 7 added coverage without changing accuracy or automation.

### Results by test round

| Round | What it is | Answers | Top 1 % | Top 3 % |
| --- | --- | --- | --- | --- |
| 1 | First test set | 86 | 87.2 | 94.2 |
| 2 | Added in step 2 | 34 | 85.3 | 88.2 |
| 3 | Added in step 4, new occupations | 54 | 94.4 | 98.1 |
| 5 | Armed forces | 4 | 100 | 100 |

### Neighbour vote, measured on held out answers

Scoring settings were chosen on 86 development answers (round 1) and checked on 88 answers from later rounds that played no part in choosing.

| Setting | Development top 1 % | Development top 3 % | Held out top 1 % | Held out top 3 % |
| --- | --- | --- | --- | --- |
| Best single match | 82.6 | 94.2 | 70.5 | 90.9 |
| With neighbour vote | 89.5 | 95.3 | 72.7 | 93.2 |

The held out gain of 2.2 points on top 1 and 2.3 points on top 3 is the honest measure of this change. After the index grew in step 6 the settings were chosen again and then frozen; the settings in use are `voteWeight 0.2, neighbours 10, titlePenalty 0.02`.

### Class of worker tie breaker

| Setting | Top 1 % | Top 3 % |
| --- | --- | --- |
| Text only | 89.3 | 94.4 |
| Text and class of worker | 91.0 | 94.4 |

The census records class of worker (own account, employee, casual labour) as a separate question. When it is known, a fixed rule raises or lowers families by 0.05: casual labour favours labourer families (NCO division 9), own account favours farmer and shopkeeper families.

### What these numbers do and do not show

* **Answers seen for the first time score lower.** When rounds 2 and 3 were first run, before any names were written in response, they scored 76.5% and 66.7% on top 1, and 88.2% and 92.6% on top 3. The 89.3% above includes names added after seeing those mistakes, so it flatters the system. Expect new answers to land between the two.
* **Top 3 is the stable number.** It stayed between 92% and 95% through every step. The tool reliably finds the right code; ranking it first is the harder part.
* **The auto accept thresholds were tuned on this same test set**, so the auto accept figures are optimistic.
* **The class of worker in the test set is simulated** from the expected code for 28 answers, because real census records are not available. Read that table as what the rule can do, not as a clean measurement.
* **Languages with fewer than 10 answers** give only a rough signal.
* **Test answers and everyday names were written by the same people**, except for the blind spot check.

### Error analysis

The model captures the **topic** of the work better than the **role**. The wrong answer is almost always a neighbour in the same line of work:

| Pattern | Example |
| --- | --- |
| Hired labourer read as owner or skilled worker | "I work for daily wages on others' fields" coded as farmer; "I carry bricks on site" coded as bricklayer |
| Learner read as teacher | "I study in college" coded as university teacher |
| Similar vehicles | Tractor read as truck; conductor read as bus driver |
| Homemaker read as domestic worker | "I stay home and do the housework" |

These are the cases a human reviewer fixes in one click from the top 3, and several are resolved by other census questions: class of worker separates labourer from owner, and "did you work in the last year" separates a homemaker from a domestic worker.

## 9. Data and credit

| File | Contents | Source |
| --- | --- | --- |
| `ncoFull.csv`, `ncoFamilyNames.csv` | NCO 2015 titles and family names | National Classification of Occupations 2015, Directorate General of Employment, Ministry of Labour and Employment, Government of India. CSV version from Kaggle: "NATIONAL CLASSIFICATION OF ORGANISATION(nco-2015)" by nemaleshwarh, https://www.kaggle.com/datasets/nemaleshwarh/national-classification-of-organisationnco-2015 |
| `ncoFamilies.csv` | 137 NCO families that have everyday names, plus 4 "not an occupation" flags and 1 armed forces flag | Compiled by the team from NCO 2015. All 137 codes were checked against the official family list |
| `aliases.csv` | 1,912 everyday names in 7 language columns | Written by the team |
| `testSet.csv` | 178 test answers with expected codes | Written by the team |

Libraries: Express, dotenv, Papa Parse, React, Vite.

Background on the census questions comes from public notifications of the Office of the Registrar General and Census Commissioner, India.

## 10. Limits

* **Four digit level.** Codes are given at the NCO family level. The matching eight digit title is shown in the evidence when one matched.
* **Occupation only.** Industry, education stream and other open text census questions are not covered.
* **Everyday names cover 137 of 437 families.** Other families are matched through their formal English titles only, which is weaker for answers in Indian languages.
* **Seven families have no individual titles** in the NCO file used (5221, 5230, 5321, 7234, 7544, 9212, 9624). They are official families and are matched through their family title and everyday names.
* **The NW and AF codes are ours, not NCO's.** NW01 to NW04 flag answers that are not an occupation; the census records non workers in a separate question. AF01 flags the armed forces, which the NCO 2015 file has no family for.
* **Family names come from the Kaggle file as they are.** A few carry small glitches, such as "Clerks General Office Clerks".
* **Everyday names were written quickly** and should be reviewed by native speakers before real use.
* **Junk can be auto accepted.** With the shipped thresholds, an answer that is not an occupation, such as "skydiving", may be coded automatically to its nearest family, and a vague answer such as "majdoor" is coded as construction labourer. The strict setting in section 8 prevents most of this at the cost of less automation.
* **Without a working key, only saved answers can be coded.** The example answers, the spot check answers and the test answers are stored with their vectors; new answers need the API.
* **A helper, not an authority.** The tool suggests; enumerators and coders decide.

## 11. What comes next

* Everyday names for all 437 families, reviewed by native speakers, and names in all 22 scheduled languages
* The same engine for the industry question, using the National Industrial Classification
* Use of the "worked last year" answer alongside class of worker
* A larger blind test set written by people outside the team
* Better separation of real but vague answers ("majdoor") from clear ones, with a follow up question suggested to the enumerator
* A pilot with a state census directorate, and reuse for other surveys that code occupation by hand
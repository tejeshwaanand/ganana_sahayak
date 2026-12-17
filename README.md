# Ganana Sahayak (गणना सहायक)

**Occupation coding for Census 2027, in 22 Indian languages and English.**
Built for the BharatGen Embeddathon 2026 using Param 2 Embedding as the only AI model.

Team: Tejeshwa Anand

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
| Bulk coding | Census coding office | Paste or upload thousands of answers, download a coded CSV, and review answers grouped by code so that the same occupation in different languages is checked once |
| About and accuracy | Anyone | Shows the index size and the latest evaluation results |

The tool only finds and shows entries from the official list. It never writes new text.

## 3. The only AI model, and every call made to it

**Param 2 Embedding (`param2-embedding`) is the only AI model in this product.** There is no LLM, no other embedding model, no reranker and no fine tuned model.

Every call goes through one function, `embedTexts` in `server/src/embed.js`, which sends a POST request to the `/v1/embeddings` endpoint with the body `{"model": "param2-embedding", "input": [...]}`.

| # | Where | File | When it happens | What is sent | How many |
| --- | --- | --- | --- | --- | --- |
| 1 | Index build | `server/src/buildIndex.js` | Once, when `npm run index` is run | Each index entry: an official NCO title or an everyday name | 5,450 texts in batches of 32, about 171 requests. Later builds only send texts that are new |
| 2 | Coding an answer | `server/src/server.js` | Each time a user codes an answer (one at a time or in bulk) | The answer text | One embedding per answer. Bulk answers go in batches of 32 |
| 3 | Evaluation | `server/src/evaluate.js` | When `npm run evaluate` is run | Each test answer | 174 texts, 6 requests, sent once and then cached |

Everything else is ordinary arithmetic and rules, with no model involved:

| Step | File | What it is |
| --- | --- | --- |
| Similarity search | `server/src/search.js` | Cosine similarity between the answer vector and every index vector |
| Neighbour vote | `server/src/search.js` | Adds a small bonus to families backed by several of the nearest entries |
| Class of worker tie breaker | `server/src/search.js` | A fixed rule that nudges scores when the class of worker is known |
| Auto accept decision | `server/src/search.js` | Two thresholds on the score and on the gap to the second choice |
| Settings search | `server/src/tune.js` | Tries scoring settings using cached vectors only |
| Offline test mode | `server/src/mockEmbed.js` | Character trigram hashing, used only to test the plumbing without a key (`EMBED_MODE=mock`). Not a model, and never used in the product or the evaluation |

All vectors are cached in `server/store/cache.json`, so a text is never sent to the model twice.

## 4. How it works

1. **Build the index (once).** Three kinds of text are embedded and saved:
   * 3,445 official NCO 2015 occupation titles
   * 141 family titles
   * 1,864 everyday names in Hindi, Marathi, Tamil, Bengali, Gujarati, Telugu, English and Hinglish, such as "राजमिस्त्री", "கொத்தனார்", "raj mistri" for the bricklayer family
2. **Embed the answer.** One call to Param 2 Embedding.
3. **Compare.** Cosine similarity against all 5,450 entries.
4. **Score each family.** A family's score is its best matching entry, plus a vote from the nearest entries. Formal titles count slightly less than everyday names.
5. **Apply the class of worker rule, if given.** For example, "casual labour" raises labourer families and lowers owner families.
6. **Decide.** If the top score and its gap to the second choice clear the thresholds, the answer is auto accepted. Otherwise it goes to a human with the top 3 suggestions.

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

**Without an API key:** this repository includes the built index, so the server starts and the About screen shows the results. Coding a new answer needs the key, because the answer has to be embedded.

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
      csv.js                CSV reading
      mockEmbed.js          offline plumbing test, not a model
      config.js             paths and settings
    data/
      ncoFull.csv           all NCO 2015 occupation titles
      ncoFamilyNames.csv    official names of the 437 NCO families
      ncoFamilies.csv       141 families that have everyday names
      aliases.csv           everyday names, one column per language
      testSet.csv           174 test answers with expected codes
    store/
      index.json            the built index
      scoring.json          chosen scoring settings
      thresholds.json       chosen auto accept thresholds
      evalReport.md         latest evaluation report
  client/
    src/App.jsx             the React app
    src/styles.css
```

To add a language, add a column to `aliases.csv` and run `npm run index`. No code change is needed.

## 8. Evaluation

### Test set

174 answers written by hand in 12 languages, each with its expected four digit code. Real census answers are confidential, so none are used. No test answer is copied from the index; this is checked by script.

### Current results

Model `param2-embedding`, index of 5,450 entries across 442 families (all of NCO 2015 plus four "not an occupation" flags).

| Language | Answers | Top 1 % | Top 3 % |
| --- | --- | --- | --- |
| **All** | **174** | **88.5** | **94.8** |
| Hindi | 25 | 92 | 96 |
| Marathi | 15 | 86.7 | 93.3 |
| Tamil | 15 | 80 | 93.3 |
| Bengali | 16 | 93.8 | 100 |
| Gujarati | 13 | 84.6 | 92.3 |
| Telugu | 13 | 92.3 | 100 |
| Kannada | 10 | 90 | 90 |
| Punjabi | 6 | 83.3 | 83.3 |
| Odia | 5 | 100 | 100 |
| Malayalam | 6 | 100 | 100 |
| Hinglish | 37 | 83.8 | 94.6 |
| English | 13 | 92.3 | 92.3 |

* **Top 1**: the first suggestion is the right code.
* **Top 3**: the right code is among the three suggestions.
* **Auto accept: 73.6% of answers are coded with no human at 95.3% precision.** Human coders handle only the remaining quarter, and they start from three suggestions.

Kannada, Punjabi, Odia and Malayalam have no everyday names in the index at all. Their scores come only from cross language matching by Param 2 Embedding.

### Blind test (round 4)

TODO: add the results of the round 4 answers here. These were written by a teammate who had not seen the index, and no names or settings were changed after they were run. This is the cleanest measure of the product.

### How we got here

| Step | Change | Index entries | Test answers | Top 1 % | Top 3 % | Auto accept % |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | First run: 72 common families | 1,006 | 86 | 80.2 | 91.9 | 68.6 |
| 2 | Added Gujarati and Telugu names; 34 new test answers | 1,109 | 120 | 85.8 | 93.3 | 70.8 |
| 3 | Added all of NCO 2015 | 4,554 | 120 | 82.5 | 93.3 | 67.5 |
| 4 | Added 69 more families, "not an occupation" flags, 54 new test answers | 5,357 | 174 | 76.4 | 92.5 | 32.2 |
| 5 | Neighbour vote scoring | 5,357 | 174 | 81.0 | 94.3 | 62.6 |
| 6 | Names for the error patterns found in step 5 | 5,450 | 174 | 88.5 | 94.8 | 73.6 |

Step 3 shows the cost of honesty: going from 72 possible codes to all 442 lowered top 1 by 3 points and left top 3 unchanged. Step 4 shows how hard unseen answers are. Steps 5 and 6 recovered the loss.

### Neighbour vote, measured on held out answers

Scoring settings were chosen on 86 development answers (round 1) and checked on 88 answers from later rounds that played no part in choosing.

| Setting | Development top 1 % | Development top 3 % | Held out top 1 % | Held out top 3 % |
| --- | --- | --- | --- | --- |
| Best single match | 82.6 | 94.2 | 70.5 | 90.9 |
| With neighbour vote | 89.5 | 95.3 | 72.7 | 93.2 |

The held out gain of 2.2 points on top 1 and 2.3 points on top 3 is the honest measure of this change. After the index grew in step 6 the settings were chosen again; the settings in use are `voteWeight 0.2, neighbours 10, titlePenalty 0.02`.

### Class of worker tie breaker

| Setting | Top 1 % | Top 3 % |
| --- | --- | --- |
| Text only | 88.5 | 94.8 |
| Text and class of worker | 90.2 | 94.8 |

The census records class of worker (own account, employee, casual labour) as a separate question. When it is known, a fixed rule raises or lowers families by 0.05: casual labour favours labourer families (NCO division 9), own account favours farmer and shopkeeper families.

### What these numbers do and do not show

* **Answers seen for the first time score lower.** When rounds 2 and 3 were first run, before any names were written in response, they scored 76.5% and 66.7% on top 1, and 88.2% and 92.6% on top 3. The 88.5% above includes names added after seeing those mistakes, so it flatters the system. Expect new answers to land between the two.
* **Top 3 is the stable number.** It stayed between 92% and 95% through every step. The tool reliably finds the right code; ranking it first is the harder part.
* **The auto accept thresholds were tuned on this same test set**, so 73.6% is optimistic.
* **The class of worker in the test set is simulated** from the expected code for 28 answers, because real census records are not available. Read that table as what the rule can do, not as a clean measurement.
* **Languages with fewer than 10 answers** give only a rough signal.
* **Test answers and everyday names were written by the same people**, except for round 4.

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
| `ncoFamilies.csv` | 137 NCO families that have everyday names, plus 4 "not an occupation" flags | Compiled by the team from NCO 2015. All 137 codes were checked against the official family list |
| `aliases.csv` | 1,864 everyday names in 7 language columns | Written by the team |
| `testSet.csv` | 174 test answers with expected codes | Written by the team |

Libraries: Express, dotenv, Papa Parse, React, Vite.

Background on the census questions comes from public notifications of the Office of the Registrar General and Census Commissioner, India.

## 10. Limits

* **Four digit level.** Codes are given at the NCO family level. The matching eight digit title is shown in the evidence when one matched.
* **Occupation only.** Industry, education stream and other open text census questions are not covered.
* **Everyday names cover 137 of 437 families.** Other families are matched through their formal English titles only, which is weaker for answers in Indian languages.
* **Seven families have no individual titles** in the NCO file used (5221, 5230, 5321, 7234, 7544, 9212, 9624). They are official families and are matched through their family title and everyday names.
* **The NW codes are ours, not NCO's.** NW01 to NW04 flag answers that are not an occupation. The census records non workers in a separate question.
* **Everyday names were written quickly** and should be reviewed by native speakers before real use.
* **A helper, not an authority.** The tool suggests; enumerators and coders decide.

## 11. What comes next

* Everyday names for all 437 families, reviewed by native speakers, and names in all 22 scheduled languages
* The same engine for the industry question, using the National Industrial Classification
* Use of the "worked last year" answer alongside class of worker
* A larger blind test set written by people outside the team

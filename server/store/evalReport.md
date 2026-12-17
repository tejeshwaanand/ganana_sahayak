# Evaluation report

Run at 2026-12-17T13:02:18.822Z with model param2-embedding (api mode), 5499 index entries across 443 families, 178 test answers.

| Language | Answers | Top 1 % | Top 3 % |
| --- | --- | --- | --- |
| All | 178 | 89.3 | 94.4 |
| hi | 26 | 92.3 | 96.2 |
| mr | 15 | 86.7 | 93.3 |
| ta | 16 | 81.3 | 93.8 |
| bn | 16 | 93.8 | 100 |
| gu | 13 | 84.6 | 92.3 |
| te | 13 | 92.3 | 100 |
| kn | 10 | 90 | 90 |
| pa | 6 | 83.3 | 83.3 |
| or | 5 | 100 | 100 |
| ml | 6 | 100 | 100 |
| hinglish | 39 | 87.2 | 92.3 |
| en | 13 | 92.3 | 92.3 |

Auto accept: 73.6% of codable answers are coded without a human at 95.4% precision (score at least 0.2, margin at least 0.06).

## Holding back

No out of scope answers in the test set.

## By test round

Round 1 answers were seen before names were added. Later rounds were written before any run on them.

| Round | Answers | Top 1 % | Top 3 % |
| --- | --- | --- | --- |
| 1 | 86 | 87.2 | 94.2 |
| 2 | 34 | 85.3 | 88.2 |
| 3 | 54 | 94.4 | 98.1 |
| 5 | 4 | 100 | 100 |

## With the class of worker tie breaker

28 test answers carry a class of worker (casual labour or own account). In this test set it is simulated from the expected code, so read this as what the rule can do when the census answer is available, not as a clean measurement.

| Setting | Top 1 % | Top 3 % |
| --- | --- | --- |
| Text only | 89.3 | 94.4 |
| Text and class of worker | 91 | 94.4 |

## Mistakes (text only)

| Answer | Language | Round | Expected | Got |
| --- | --- | --- | --- | --- |
| मार्केट यार्डात पोती उचलतो | mr | 1 | 9333 | 5211 Stall and Market Salespersons |
| கட்டிட வேலையில் கல் சுமக்கிறேன் | ta | 1 | 9313 | 7114 Concrete Placers, Concrete Finishers and Related Workers |
| আমি লোকের জমিতে দিনমজুরি করি | bn | 1 | 9211 | 6111 Field Crop and Vegetable Growers |
| દરજી કામ કરું છું | gu | 1 | 7531 | 5223 Shop Sales Assistants |
| રિક્ષા ચલાવું છું | gu | 1 | 8321 | 9331 Hand and Pedal Vehicle Drivers |
| నేను వ్యవసాయ కూలీని | te | 1 | 9211 | 6111 Field Crop and Vegetable Growers |
| school me chote bacho ko padhati hu | hinglish | 1 | 2341 | NW02 Not an occupation: student |
| kachra gaadi pe kaam karta hu | hinglish | 1 | 9611 | 8322 Car, Taxi and Van Drivers |
| ghar ki putai karta hu | hinglish | 1 | 7131 | NW01 Not an occupation: household duties |
| college me padhata hu | hinglish | 1 | 2310 | NW02 Not an occupation: student |
| i work as a watchman in an apartment | en | 1 | 5414 | 9111 Domestic Cleaners and Helpers |
| ಗಾರೆ ಕೆಲಸ ಮಾಡುತ್ತೇನೆ | kn | 2 | 7112 | 7231 Motor Vehicle Mechanics and Repairers |
| ਦਰਜ਼ੀ ਦਾ ਕੰਮ ਕਰਦਾ ਹਾਂ | pa | 2 | 7531 | 5223 Shop Sales Assistants |
| अनाज मंडी में बोरियां ढोता हूँ | hi | 2 | 9333 | 5211 Stall and Market Salespersons |
| வீடு கட்டும் இடத்தில் கொத்தனாராக வேலை செய்கிறேன் | ta | 2 | 7112 | 9111 Domestic Cleaners and Helpers |
| घरांना रंग देण्याचे काम करतो | mr | 2 | 7131 | 9111 Domestic Cleaners and Helpers |
| रोडवेज बस में टिकट काटता हूँ | hi | 3 | 5112 | 8331 Bus and Tram Drivers |
| தோட்ட வேலை செய்கிறேன் செடிகளை பராமரிக்கிறேன் | ta | 3 | 6113 | 6111 Field Crop and Vegetable Growers |
| abhi padhai kar raha hu | hinglish | 3 | NW02 | 8322 Car, Taxi and Van Drivers |

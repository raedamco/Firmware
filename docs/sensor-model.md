# How often can a parking sensor be wrong?

A sensor can miss a 1.5-second alert deadline and still detect a 45-minute visit. Start with the visit, tariff and payment method. Then use the separate accuracy experiment to see how signal quality affects a short alert deadline.

[Try the sensor lab](https://raedam-front-facing-website.web.app/lab/) · [Read the firmware](../src/RaedamParking.h) · [Inspect the calculator](https://github.com/raedamco/Front-Facing-Website/blob/main/public/lab/model.js) · [Review the tests](https://github.com/raedamco/Front-Facing-Website/blob/main/tests/lab.spec.js)

## Parking economics

A driver paying $2 per hour for 45 minutes owes $1.50 under proportional billing. Suppose a garage has 100 such visits per day. Scanning once per minute and requiring three matches gives an ideal confirmation delay of two to three minutes. That lag exposes $8.33 of the garage’s $150 in daily charges. If the app collects the full fare from arrival, the delay costs **$0** in missed payments. If 20% of the unseen time goes unpaid, the example yields **$1.67 per day** in missed revenue.

The scenarios illustrate different uses of a paid garage. For local context, [Portland’s SmartPark garages](https://www.portland.gov/transportation/parking/smartpark) list $2.35 for the first hour under the July 2026 rates. A ticket records entry at the gate. The lab uses a hypothetical hourly rate and proportional billing. Minimums, caps, permits, free periods and validation change the amount due. The selected 20% unpaid share is an adjustable assumption, with no measured collection data behind it.

| Stay | Scan interval | Three-match delay if the car stays | Chance the whole visit goes unseen | Mean unseen time |
| --- | ---: | ---: | ---: | ---: |
| 45-minute campus visit | 250 ms | 500–750 ms | 0% | 625 ms |
| 45-minute campus visit | 1 min | 2–3 min | 0% | 2.5 min |
| 10-minute stop | 4 min | 8–12 min | 50% | 9.5 min |
| 10-minute stop | 5 min | 10–15 min | 100% | 10 min |
| 8-hour commute | 5 min | 10–15 min | 0% | 12.5 min |

Three votes at five-minute intervals can catch a commuter but leave a newly open space hidden for 10–15 minutes. A garage directing drivers to open spaces may care more about that delay than the fraction of a long stay it misses. The example assumes every scan is correct and the last state persists until the next confirmation. **The portable firmware expires a reading after five seconds.** Minute-scale intervals require a different freshness policy. The short-deadline accuracy experiment uses the portable timing limits.

### Choosing a cadence for the map

Suppose a driver reaches the next aisle in ten seconds. Set that as the time available to register a departure. For a map target T, visit length S and k matching samples, a candidate interval must satisfy **Δ ≤ min(T, S) / k** under the ideal model. The longest listed interval meeting both targets with three votes is one second. That means 3,600 scans per space per hour, compared with 14,400 at 250 ms. The faster option leaves more time for retries or network delay. Scan count alone cannot predict battery life.

The lab also checks the average space-hours required at the fictional 120-space garage. A load above 120 × 24 space-hours cannot fit in a single day. Passing that check still allows congestion at peak arrival times.

### Visit and vacancy calculation

Let S be the stay, Δ the scan interval, k the required matches and U the wait to the first scan. Each trial begins with a confirmed open space and U uniform on [0, Δ). All times below use the same units. For each visit the first possible confirmation is D = (k − 1)Δ + U. The sensor must confirm before departure.

```text
h = P(D < S)                 = clamp(S/Δ − (k − 1), 0, 1)
P(whole visit missed)        = 1 − h
E(unseen time)               = h × [(k − 1)Δ + hΔ/2] + (1 − h) × S
E(stale occupied time)       = h × [kΔ − hΔ/2]
```

For a partial catch, only phases U below hΔ succeed. The same clock continues after departure. Among these successful visits the wait to the next scan ranges from (1 − h)Δ to Δ. Adding k − 1 more intervals gives the delay until a clear reading is confirmed. Missed visits leave no stale occupied signal. The formula also covers the case where every visit registers and the departure phase is uniform.

Multiply mean unseen **hours** by daily chargeable visits and the hourly price to get the revenue exposed. The selected unpaid fraction of that exposure is the potential missed revenue. Stale hours times the same volume and price give a **separate opportunity ceiling** if a paying replacement would take every open space immediately. A garage with spare capacity may lose nothing. The calculation assumes separate visits, an uninterrupted clear interval after departure and no alternate space for a waiting driver. It excludes the effect of charging through a delayed departure. Never add exposure, missed revenue and this ceiling together.

[Visit calculator source](https://github.com/raedamco/Front-Facing-Website/blob/main/public/lab/economics.js) · [Tests against 1,200 arrival phases per scenario](https://github.com/raedamco/Front-Facing-Website/blob/main/tests/economics.spec.js)

## What the accuracy numbers mean

All percentages below are **conditional model estimates for a single space**. The sensor thresholds come from the portable firmware. The noise, interference, timing and dropout assumptions are synthetic. None of these percentages establish fleet performance, hardware lifetime or field accuracy.

| Metric | Trial and failure condition |
| --- | --- |
| Missed arrival | A vehicle arrives and remains present. No occupied confirmation occurs by the chosen deadline. |
| Missed departure | A vehicle leaves and the space stays empty. No open confirmation occurs by the deadline. |
| False occupied | At least one occupied confirmation during one continuously empty hour. |
| False open | At least one open confirmation during one continuously occupied hour. |
| Unknown | At least one run of three invalid readings in the hour. The lab reports empty and occupied conditions separately. |
| Mean delay | Time to the first occupied confirmation, averaged only over arrivals caught by the deadline. |

Trials start with no pending streak. A real transition starts from the previous confirmed state. An hourly trial starts with the correct state. Each window starts with a fresh vote. Unknown, false confirmations and late detections can overlap. Adding those percentages would count some trials twice.

## A worked comparison

Reset the calculator for a **1.5 s deadline, three matching votes and 250 ms between scans**. The portable library's default scan interval and confirmation count are 250 ms and three. The deadline is a demonstration choice.

| Input | Missed arrival | Missed departure | False occupied in an empty hour | False open in an occupied hour | Unknown in an empty hour | Mean delay |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ultrasonic | 0.0144% | 0.0144% | 1.345% | 1.345% | 5.612% | 629 ms |
| Light | 0.0154% | 0.0156% | 1.345% | 1.345% | 5.683% | 629 ms |
| Digital | 0.0982% | 0.0181% | 2.728% | 25.172% | 5.612% | 639 ms |
| Ultrasonic + light | 0.0359% | 0.0362% | 0.266% | 0.266% | 14.835% | 632 ms |
| Optical time of flight | 0.0144% | 0.0144% | 1.345% | 1.345% | 5.612% | 629 ms |

The paired example sends conflicting votes to the invalid counter. Under these assumptions that lowers false confirmations and raises the chance of an unknown state. A different set of inputs can reverse a ranking. In particular, the optical module uses short bench distances, so this table cannot select a sensor for a full-size garage.

Changing only the ultrasonic scan interval gives the following results.

| Interval | Ideal delay range | Missed arrival by 1.5 s | False occupied in an empty hour | Unknown in an empty hour |
| ---: | ---: | ---: | ---: | ---: |
| 100 ms | 200–300 ms | 0.00000170% | 65.16% | 98.58% |
| 250 ms | 500–750 ms | 0.0144% | 1.345% | 5.612% |
| 500 ms | 1,000–1,500 ms | 0.7469% | 0.00211% | 0.0221% |
| 750 ms | 1,500–2,250 ms | 100% | 0.0000815% | 0.00416% |

At 100 ms the assumed disturbance often outlasts a scan. The hourly metric asks whether a wrong indication occurs even once in 36,000 attempts. It says nothing about how long the indication lasts. The calculator distinguishes the first confirmation from the final displayed state.

## Measurement tolerances

### Ultrasonic

The [ultrasonic sketch](../examples/Ultrasonic/Ultrasonic.ino) measures the round trip. An echo of 4,000 µs yields 68.6 cm. An echo of 12,000 µs yields 205.8 cm. These are the two synthetic targets used by the lab.

```text
reported distance (cm) = echo (µs) × 0.0343 / 2
mean before rounding   = target distance × 343 / actual sound speed + bias
one timer count         = 0.01715 cm
```

The constants assume sound speed in metres per second. Set the actual speed in the calculator to explore a scale error while the firmware keeps its 343 m/s conversion. The default bias is zero and the assumed distance noise is 6 cm standard deviation.

| Vote | Firmware distance | Accepted whole microseconds |
| --- | --- | ---: |
| Occupied | 2 through 100 cm | 117–5,830 |
| Hold | Above 100 and below 110 cm | 5,831–6,413 |
| Open | 110 through 400 cm | 6,414–23,323 |
| Invalid | Out of range or no echo | All other counts |

The simulator rounds to the nearest whole microsecond. The upper edge for an occupied vote is (5,830 + 0.5) × 0.01715 = 99.993075 cm. A 68.6 cm target has 31.393075 cm of margin to that edge. Subtracting three times the assumed 6 cm standard deviation leaves 13.393075 cm.

### Light, digital and optical

| Input | Conversion and thresholds | Synthetic assumptions |
| --- | --- | --- |
| [Light sensor](../examples/LightSensor/LightSensor.ino) | Clamp (reading − 800) / (300 − 800) to [0, 1]. At least 0.6 means occupied and at most 0.4 means open. Counts 501–599 hold. | Occupied 300, empty 800, noise σ = 55 counts, zero shift. Rounded values outside 0–1,023 are modeled as invalid. A physical ADC may clip at its rails. |
| [Digital presence](../examples/DigitalPresence/DigitalPresence.ino) | The configured active level means occupied. Reversing both wiring and configuration preserves the logical probabilities. | On valid reads, the assumed wrong-bit probabilities are 0.1% when empty and 0.8% when occupied. |
| [Optical time of flight](../examples/TimeOfFlight/TimeOfFlight.ino) | Round to millimetres. A reading of 3–35 cm votes occupied and 45–100 cm votes open. Between these bands, hold. | Close target 20 cm, far target 70 cm, noise σ = 3 cm, zero bias. This is bench geometry. The sketch's 50 ms timeout and five-second initialization retry schedule are outside the model. |

The [light calibration example](../examples/CalibrateLight/CalibrateLight.ino) can use either direction of response. The library's default calibration requires at least 32 samples at each endpoint, a span of at least 50 counts and the entire observed window inside the appropriate voting band. The lab fixes the example endpoints and shifts the readings to explore changing illumination.

For a continuous reading with expected value μ and noise σ, the signed margin to the correct rounded interval [L, U) is the smaller of μ − L and U − μ. A negative margin means the expected reading is already outside the desired interval. A positive margin after subtracting 3σ keeps the nominal three-standard-deviation band inside that interval. A persistent bias, a shared shadow or a missing echo can defeat that test.

## From measurement noise to votes

Let Φ be the standard normal cumulative distribution. The probability of rounding into a vote band equals

```text
G(L, U, μ, σ) = Φ((U − μ)/σ) − Φ((L − μ)/σ)
```

The bounds include half a count on each side of the accepted integer range. At zero noise the calculation uses an exact interval check. At nonzero noise the implementation evaluates small tail probabilities directly to avoid subtracting nearly equal numbers.

A fresh continuous reading has an assumed loss probability d = 0.002. A surviving reading uses the opposite target's mean with probability s = 0.0005. This is a simple way to represent a stray reflection or a lighting change that resembles the other state. The following equation gives the marginal probability for each valid vote.

```text
q = (1 − d) × [(1 − s) G(correct reference) + s G(opposite reference)]
```

Invalid probability includes losses and readings outside the accepted domain. The digital model substitutes its two conditional bit probabilities for the Gaussian mixture.

### Paired evidence

The [dual sensor sketch](../examples/DualSensor/DualSensor.ino) requires identical valid evidence. Two holds give hold. Conflicting votes or any invalid sample give invalid.

For a given valid vote, let A and B be the ultrasonic and light marginal probabilities. Let A₀ and B₀ use normal references, and A₁ and B₁ use opposite references. Each term already includes its sensor's loss probability. With probability h, both sensors share the same decision about which reference to use. Otherwise they draw independently.

```text
P(both give this vote) = (1 − h) A B + h [(1 − s) A₀ B₀ + s A₁ B₁]
P(invalid)             = 1 − P(occupied) − P(open) − P(hold)
```

The default h is 20%. Gaussian noise and read losses remain independent given the selected references. Under the default timing assumptions, varying h from 0% to 100% moves the paired false-occupied risk in an empty hour from 0.000662% to 1.342%. This range is a sensitivity analysis, not a statistical confidence interval.

## Consecutive scans and correlated errors

At interval Δ, the model copies the previous vote category with probability ρ = exp(−Δ / τ), then otherwise draws a fresh vote. The default persistence τ is 80 ms. Setting it to zero makes scans independent. This is a first-order Markov model on vote categories. In paired mode the copied category is the combined decision.

For a target vote with stationary probability q, the chance of another match after a match is a = ρ + (1 − ρ)q. After a nonmatch, it is b = (1 − ρ)q. The chance that the first k scans all match is q a^(k−1). The chance of at least one matching streak in an hour requires accounting for overlapping windows.

For example, the default empty ultrasonic space has q ≈ 0.000499 for an occupied vote. At 250 ms, ρ ≈ 0.04394. Three occupied votes at the start have probability 9.84 × 10⁻⁷. Independent draws would give q³ ≈ 1.24 × 10⁻¹⁰. Over 14,400 scans, the estimated hourly risk changes from 0.000179% under independence to 1.345% with the assumed persistence.

### First-passage recurrence

Let uⱼ be the probability of no completed run and exactly j trailing matches. A trial starts at u₀ = 1. Use b = q on the first scan. For k ≥ 2 each subsequent update uses the previous vector on the right.

```text
first completion  = a u[k−1]
next u[0]         = (1−b) u[0] + (1−a) sum(u[1] … u[k−1])
next u[1]         = b u[0]
next u[j]         = a u[j−1]                   for 2 ≤ j < k
```

For k = 1, completion has probability b u₀ and only (1 − b) u₀ survives. The calculator sums first completions and separately preserves the surviving probability for rare misses. A hold or invalid reading breaks a candidate streak. The unknown calculation uses invalid as the target and a fixed k of three.

The portable [tracker](../src/RaedamParking.h) also resets after a gap of at least 5,000 ms since the last valid sample. With uninterrupted fixed polling at the lab's longest interval, three invalids arrive within 4,500 ms. A stopped loop, delayed radio delivery and initialization failures require a separate outage model. The older ESP32 demonstration uses a single 100 cm threshold and a 60-second interval. Under perfect sensing, that timing alone misses 97.5% of arrivals by a 1.5-second deadline.

## Arrival phase and latency

The wait U to the first scan is uniform from 0 to Δ. A real event lasts at least through the deadline T. Write T/Δ = n + f with integer n and 0 ≤ f < 1. There are n scans with probability 1 − f and n + 1 scans with probability f. Perfect readings still have a timing-only miss probability of max(0, min(1, k − T/Δ)).

Let Fⱼ be the probability of first confirmation on scan j without a deadline. Define wⱼ = max(0, min(1, T/Δ − j + 1)). Only this fraction of arrival phases permits scan j before the deadline.

```text
P(on time)          = sum(Fⱼ wⱼ)
E(delay | on time)  = sum(Fⱼ wⱼ [(j−1)Δ + wⱼ Δ/2]) / P(on time)
```

The conditional mean is undefined when no detection is possible. With perfect votes and no time limit the mean is (k − ½)Δ.

## Verification and field work

The [test suite](https://github.com/raedamco/Front-Facing-Website/blob/main/tests/lab.spec.js) compares the recurrence with direct enumeration of short vote sequences, including fractional final intervals. It checks all echo counts from 0 through 24,000 µs, the 10-bit ADC range plus its neighbors, optical millimetre boundaries, invalid streaks, correlation extremes and normalized probabilities across all five configurations.

To reproduce the calculations and browser checks, use Node.js 24 in a checkout of the showcase.

```sh
git clone https://github.com/raedamco/Front-Facing-Website.git
cd Front-Facing-Website
npm ci
npx playwright install chromium
npx playwright test tests/lab.spec.js tests/economics.spec.js
```

A field estimate needs an independent arrival and departure record, raw readings with timestamps, rejected reads, sensor placement, light and weather conditions, and known outages. Fit noise and bias separately by physical state. Compare streak lengths and the frequency of simultaneous disturbances with model predictions. Hold out entire spaces and days when validating. Report misses per labeled event and false confirmations per independently observed hour, with uncertainty intervals that account for clustering by site and time. No field trials or fitted confidence intervals are claimed here.

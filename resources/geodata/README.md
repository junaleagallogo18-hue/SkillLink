# A02.2 location-based service discovery

## Pilot boundaries

The service area resolver uses three unchanged features extracted from the simplified geoBoundaries gbOpen Philippine ADM3 snapshot. The geographic reference year is 2020. Boundary ID is `PHL-ADM3-30758251`, snapshot `1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc`, built November 2, 2026. The distribution attributes the original data to NAMRIA, PSA and OCHA Philippines under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). SkillLink extracted a subset and appended internal area slugs. Sources are the [geoBoundaries metadata](https://www.geoboundaries.org/api/current/gbOpen/PHL/ADM3/), the [pinned simplified GeoJSON](https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/PHL/ADM3/geoBoundaries-PHL-ADM3_simplified.geojson), and the [source dataset](https://data.humdata.org/dataset/philippines-administrative-levels-0-to-3).

| SkillLink area | Included feature ID | PSA PSGC |
| --- | --- | --- |
| Butuan City | `30758251B40432952014056` | `1630400000` |
| Buenavista, Agusan del Norte | `30758251B86646587221243` | `1600201000` |
| Cabadbaran City | `30758251B74147455062231` | `1600203000` |

These are operational pilot boundaries. The resolver rejects overlaps and pins within 0.0005 degrees of a polygon edge as ambiguous. The buffer represents approximately 55 m locally and does not establish the accuracy of the simplified dataset. Field-test sites near boundaries before relying on coverage decisions there. The three software service areas do not expand the manuscript's Butuan City research locale or establish recruitment or evaluation in the other two areas.

## Workflow and rules

Customers choose a service, start from the device or an alternate location, adjust a Leaflet/OpenStreetMap pin, enter a verified address or landmark, and confirm. A saved account location is optional. When explicitly requested, the reverse geocoder receives a rounded pin to suggest a street-level address. SkillLink retains the original confirmed pin for coverage and approved booking use. The configurable `JOB_REVERSE_GEOCODER_URL` defaults to Nominatim. Address lookup can fail independently of coverage resolution.

Authenticated POST requests carry job coordinates in the request body. The Laravel server derives the municipality and rejects conflicting submitted area slugs. Discovery combines the derived municipality with the selected service and the provider's advertised coverage. The Haversine distance between job and provider pins uses a 6,371 km radius. The utility score is `round(60 × max(0, 1 − distance_km / 50) + availability_points, 1)`. A valid requested one-hour Philippine-time interval contributes 40 points. Qualification status filters the selected service independently of the score. A distance of 50 km or more contributes zero distance points. It remains possible for the provider to serve the confirmed area.

Changing the location returns the customer to the confirmation flow. Updated results determine whether the selected provider can resume booking. The booking form fetches fresh slots for the resulting location, and submission validates the location, live coverage, catalog service, and appointment. Approval rechecks coverage and service for requests with an area snapshot and rechecks scheduling under the provider lock. Legacy requests without an area snapshot retain their prior approval path. Confirmed booking locations remain recorded as originally submitted.

'use strict';

function buildAntipodeQuery(latitude, longitude) {
  return `SELECT ?place ?placeLabel ?objecttypeLabel ?image
WHERE {
  ?place wdt:P31 ?objecttype .
  SERVICE wikibase:around {
    ?place wdt:P625 ?location .
    bd:serviceParam wikibase:center "Point(${longitude} ${latitude})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "10" .
    bd:serviceParam wikibase:distance ?distance .
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
  OPTIONAL { ?place wdt:P18 ?image }
}
ORDER BY ?distance
LIMIT 50`;
}

module.exports = { buildAntipodeQuery };

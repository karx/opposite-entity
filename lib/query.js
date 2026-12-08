'use strict';

function buildAntipodeQuery(latitude, longitude) {
  return `SELECT ?place ?placeLabel ?objecttypeLabel ?image ?location ?distance
WHERE {
  {
    SELECT ?place (SAMPLE(?ot) AS ?objecttype) (SAMPLE(?img) AS ?image) (SAMPLE(?loc) AS ?location) (MIN(?dist) AS ?distance)
    WHERE {
      SERVICE wikibase:around {
        ?place wdt:P625 ?loc .
        bd:serviceParam wikibase:center "Point(${longitude} ${latitude})"^^geo:wktLiteral .
        bd:serviceParam wikibase:radius "10" .
        bd:serviceParam wikibase:distance ?dist .
      }
      OPTIONAL { ?place wdt:P31 ?ot }
      OPTIONAL { ?place wdt:P18 ?img }
    }
    GROUP BY ?place
    ORDER BY ?distance
    LIMIT 50
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" }
}
ORDER BY ?distance`;
}

module.exports = { buildAntipodeQuery };

/**
 * Warms up Google's map servers for a page that is about to need them.
 *
 * Only for the game and lobby layouts. Connecting hands Google the visitor's IP
 * address, so pages without a map should not do it.
 */
export function MapsPreconnect() {
  return (
    <>
      <link rel="preconnect" href="https://maps.googleapis.com" />
      <link rel="preconnect" href="https://maps.gstatic.com" />
      <link
        rel="dns-prefetch"
        href="https://streetviewpixels-pa.googleapis.com"
      />
    </>
  );
}

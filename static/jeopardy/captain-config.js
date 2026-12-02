/* The public board talks directly to the hosted service. LAN rehearsals use Node. */
const captainApi = location.hostname === "dayoblog.pages.dev"
  ? "https://jeopardy.danielsungsu.kim/captain-api/"
  : "/captain-api/";

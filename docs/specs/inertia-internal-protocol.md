# internal/inertia/protocol

Package `internal/inertia/protocol` holds the encoder and the route rules of `inertia`. Ejected instances in the Spira module can import it. Packages outside Spira cannot.

## Interface

```lgo
type List string
func (list List) Contains(key string) bool

type Visit struct {
	Inertia       bool
	Prefetch      bool
	Precognition  bool
	Version       string
	Component     string
	Only          List
	Except        List
	Reset         List
	ExceptOnce    List
	ValidateOnly  List
	ErrorBag      string
	PrependScroll bool
}

func ReadVisit(h http.Header) Visit
func BackTarget(req *http.Request) string

type Route struct {
	Version string
	Check   func(*web.Context) error
	Run     web.Handler
	Fail    func(*web.Context, int, fault.View) (web.Reply, error)
}

func Validate(id string, hasLayout bool, hasHandler bool)
func Serve(ex *web.Context, route Route) (web.Reply, error)
func MarkLocation(ex *web.Context, to string) web.Reply

type Flag uint8

const (
	ClearHistory Flag = 1 << iota
	PreserveFragment
)

func SetFlag(ex *web.Context, flag Flag)
func AddFlash[T any](ex *web.Context, key string, value T) error

type When uint8

const (
	Regular When = iota
	Always
	Optional
	Deferred
)

type Merge uint8

const (
	Replace Merge = iota
	Append
	Prepend
	Deep
)

type Once struct {
	Key   string
	For   time.Duration
	Fresh bool
}

type Scroll struct {
	PageName string = "page"
	Previous string?
	Next     string?
	Current  string?
}

type Rule struct {
	When    When
	Group   string
	Merge   Merge
	At      string
	MatchOn []string
	Once    Once?
	Scroll  Scroll?
	Rescue  bool
}

type Prop interface {
	Rule() Rule
	Encode(context.Context, *bytes.Buffer) error
}

type Shell struct {
	ID      string
	Version string
	Status  int
	Encrypt bool
	Layout  func(*web.Context, string, view.Node) view.Node
}

type Doc struct {
	// unexported fields
}

func Open(ex *web.Context, component string) (*Doc, error)
func AddPage[F any](doc *Doc, tag string, value F) error
func AddShared[F any](doc *Doc, tag string, value F) error
func Encode[T any](out *bytes.Buffer, value T) error
func Close(ex *web.Context, d *Doc, shell Shell) (web.Reply, error)

var ErrOutsideRoute = fault.New("inertia.outside_route", fault.Internal, "internal error")
var ErrCarryTooLarge = fault.New("inertia.carry_too_large", fault.Internal, "internal error")
var ErrEncode = fault.New("inertia.encode_failed", fault.Internal, "internal error")
```

## Requirements

### Visits and routes

- `Validate` MUST panic at registration if the layout or handler is missing.
- `Validate` MUST reject an element ID that does not match `^[A-Za-z][A-Za-z0-9_-]*$`.
- `ReadVisit` MUST treat a nonempty `X-Inertia` header as a visit.
- `Purpose: prefetch` or a `Sec-Purpose` value that starts with `prefetch` MUST identify a prefetch.
- `ReadVisit` MUST keep the list headers as strings.
- `List.Contains` MUST compare trimmed, nonempty comma-separated tokens with the complete key.
- `Serve` MUST add `X-Inertia` to `Vary` without replacing other fields or repeating that name.
- On a GET visit, `Serve` MUST compare `X-Inertia-Version` with `Route.Version` before validation or handler execution.
- A missing version MUST count as an empty string.
- On a difference, `Serve` MUST return an empty 409 without `X-Inertia`.
- That reply MUST include `X-Inertia-Location` with the request path and query and `X-Inertia-Version` with the route version.
- A version conflict MUST NOT read the carry cookie or call `Check` or `Run`.
- Next, `Serve` MUST process `Precognition: true` without calling `Run`.
- That response MUST include `Precognition: true` and add `Precognition` to `Vary`.
- If present, `Check` MUST supply the validation result.
- `Precognition-Validate-Only` MUST restrict field errors to the listed names.
- With no remaining errors, validation MUST return 204 with `Precognition-Success: true`.
- With field errors, validation MUST return 422 with the first message per field under `errors`.
- Validation MUST return any other error to `web` unchanged.
- Otherwise, `Serve` MUST call `Run` once and adapt its result before the router writes the reply.
- `Serve` MUST NOT intercept a stage reply or error.

### Errors and redirects

- For visits other than GET and HEAD, field errors MUST cause a 303 redirect to `BackTarget`.
- The carry MUST retain the first message for each field.
- `BackTarget` MUST return only the path and query of a same-origin `Referer`.
- A missing, invalid or foreign origin MUST select `/`.
- A decoded path that starts with `//` or `/\` MUST select `/`.
- For other handler errors, `Serve` MAY call `Fail` only for a visit, GET or HEAD.
- `Fail` MUST receive `web.StatusOf(err)` and `fault.Public(err)`.
- A status below 400 or equal to 499 MUST bypass `Fail`.
- If `Fail` fails or does not run, `Serve` MUST return the original error to `web`.
- For a rendered error with status 500 or higher, `Serve` MUST log `inertia: handler failed` with its cause.
- On visits, marked targets and targets with a different authority MUST return 409 with `X-Inertia-Location`, even with a fragment.
- For HTTP, HTTPS and scheme-relative targets, `Serve` MUST compare hostnames without regard to case and compare ports. It MUST treat a default port as an omitted port. A scheme-relative target MUST use the request scheme to determine its default port.
- For other visit redirects with a fragment, the route MUST return 409 with `X-Inertia-Redirect` unless the client requests a prefetch.
- Redirects with schemes other than HTTP and HTTPS MUST remain `web.Redirect` for the router to refuse.
- After PUT, PATCH, DELETE or QUERY, a remaining visit redirect with status 301 or 302 MUST use 303.
- Outside a visit, `MarkLocation` MUST return an ordinary redirect.

### Page encoding

- The caller MUST open one document, add page fields, add shared fields, then return the result of `Close`.
- `Open` MUST reject an empty component.
- Each field MUST use the JSON name before the first comma.
- The encoder MUST omit fields with the name `-`.
- A page name MUST replace the same shared name before the shared prop loads.
- `sharedProps` MUST list the remaining shared names in declaration order.
- The encoder MUST resolve selected props in declaration order with the request context.
- `Encode` MUST use static scalar encoders or a JSON method, without reflective prop lookup.
- `Encode` MUST support slices of built-in scalar values and maps from strings to strings.
- `Encode` MUST accept named forms of the supported slices and maps. A collection's `json.Marshaler` method MUST take precedence.
- Otherwise nil slices and maps MUST encode as `null`. Non-nil byte slices MUST use standard base64 encoding.
- `Encode` MUST reject nonfinite numbers and invalid JSON.
- The page MUST escape `<`, `>` and `&` in strings, including names and flash values.
- `Close` MUST write `component`, `props`, `url` and `version` in that order.
- `url` MUST contain the request path and query, including any trailing slash.
- A page without an explicit `errors` prop MUST include the carried errors or an empty object.
- If errors exist, `X-Inertia-Error-Bag` MUST put the errors under that bag name.
- Empty metadata lists and false history flags MUST NOT appear.
- `Close` MUST change status 0 to 200.
- A visit MUST receive `web.Raw` with `application/json` and `X-Inertia: true`.
- Another request MUST receive the rendered `Layout` with `text/html; charset=utf-8`.
- The mount MUST contain a JSON script with `data-page` before an empty `div` with the same ID.
- A rendering error MUST NOT commit a response header or consume the carry.

### Prop selection

- A partial reload MUST be a visit with `X-Inertia-Partial-Component` equal to the page component.
- `X-Inertia-Partial-Data` MUST select top-level names before `X-Inertia-Partial-Except` removes names.
- A missing selection list MUST select all names before exclusions.
- For a dotted path, the selector MUST use its first segment.
- An `Always` prop MUST ignore selection and exclusion lists.
- A full visit MUST skip optional and deferred props.
- Only full visits MUST announce deferred groups in `deferredProps`.
- An empty group name MUST select `default`.
- A rescued deferred load failure MUST omit the prop, log its cause and list its name in `rescuedProps`.
- `Merge` MUST select `mergeProps`, `prependProps` or `deepMergeProps` and include the `At` suffix when present.
- `matchPropsOn` MUST prefix each match path with the prop name.
- `X-Inertia-Reset` MUST remove merge labels and set `reset` for a scroll prop.
- A scroll prop MUST merge at `At` or `data`. The direction MUST follow the [scroll merge rules](inertia.md#merging-and-caching).
- `scrollProps` MUST include `pageName`, `previousPage`, `nextPage`, `currentPage` and `reset`.
- Absent cursors MUST encode as null.
- Canonical unsigned decimal cursors within the safe JavaScript integer range MUST encode as numbers.
- Other cursors MUST encode as strings.
- A once prop MUST use its key or its name in `onceProps`.
- The encoder MUST reject duplicate once keys.
- `expiresAt` MUST equal the render time plus `For` in Unix milliseconds, or null for zero duration.
- `X-Inertia-Except-Once-Props` MUST skip a cached prop on full visits unless `Fresh` or `Always` applies.

### Carry cookie

- `AddFlash` MUST replace an earlier value for the same key.
- On a successful page, `Close` MUST include pending flash at the page root.
- `SetFlag` MUST retain the requested history flags until the next page.
- A redirect or control reply MUST retain unread carry values.
- New values MUST replace old values with the same key.
- A prefetch MUST NOT read, write or delete the carry cookie.
- The cookie name MUST be `__Host-spira-inertia`.
- The cookie MUST use `Path=/`, `Secure`, `HttpOnly`, `SameSite=Lax` and a lifetime of 300 seconds.
- Its value MUST contain one JSON object in unpadded base64url.
- The object MAY contain `errors`, `flash`, `clearHistory` and `preserveFragment` only.
- `errors` MUST map field names to strings.
- `flash` MUST map names to JSON values.
- Each present flag MUST be true.
- The encoded value MUST NOT exceed 4000 bytes.
- The decoder MUST reject duplicate names, invalid values and trailing data.
- The server MUST log a rejected cookie once without its value.
- A successful page MUST delete a received cookie, including a rejected cookie.

### Code table

| Code | Kind | Message |
|---|---|---|
| `inertia.outside_route` | internal | internal error |
| `inertia.carry_too_large` | internal | internal error |
| `inertia.encode_failed` | internal | internal error |

## Errors

- `ErrOutsideRoute` indicates `Open` or `AddFlash` outside an Inertia route.
- `ErrCarryTooLarge` indicates an outgoing cookie value longer than 4000 bytes.
- `ErrEncode` indicates an unsupported value, invalid page data or layout failure.
- A prop failure wraps its cause as `inertia: prop <name>: <cause>`.
- A layout failure wraps its cause as `inertia: render layout: <cause>`.
- The server logs `inertia: carry cookie rejected` for an invalid cookie.

## Proof

- `TestValidateRegistration` checks the element ID and required callbacks.
- `TestServeOrder` checks version conflicts before validation and handler execution.
- `TestPrecognitionFiltersBeforeSideEffects` checks validation, filtering and the handler boundary.
- `TestHandlerFailureFallsBackToOriginalFault` checks public errors, logging, cancellation and failed error pages.
- `TestBackTarget`, `FuzzBackTarget`, `TestVisitRedirectPolicy` and `FuzzRedirectAdapt` check redirect targets and status conversion.
- `TestVisitRedirectAuthorities` checks default ports, distinct ports, scheme-relative targets and IPv6 hosts.
- `TestOnlySelectedPropsRunInOrder` and `FuzzVisitLists` check selection, shadowing and list boundaries.
- `TestStaticPropCollections` and `TestDuplicateOnceKeyDoesNotEmitAmbiguousJSON` check collection encoding and key conflicts.
- `TestNamedPropCollections` and `TestNamedPropCollectionErrors` check named collections, nil and empty values, and unsupported inputs.
- `TestOnceScrollAndMergeMetadata` and `TestFreshExpiryUsesUnixMilliseconds` check the merge and cache metadata.
- `TestRescueOmitsOnlyFailedDeferredLoads` checks the response after a load error.
- `TestPageScriptIsSafeAndRoundTrips` and `TestEncodingFailureDoesNotCommitOrConsume` check page safety and failure behavior.
- `TestCarryCodec` checks redirect, prefetch, error bags, flash and history across requests.
- `TestRejectMalformedCarryWithoutLoggingItsText` and `TestCarryCannotInjectMarkup` check hostile cookie values.
- `TestCarryBoundAndOutsideRoute` and `FuzzCarryCookie` check the size limit and round trips.
- `TestProtocolFaults` compares the code table with the declarations and checks disclosure.

## Not in scope

- The package does not run JavaScript, store sessions or select individual fields inside a nested prop.

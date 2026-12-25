# inertia

Package `inertia` serves [Inertia](https://inertiajs.com/the-protocol) pages for client release 3.11.0. A handler selects a component and supplies typed props. The browser renders the component.

## Interface

```lgo
type App[S any] struct {
    Version        string
    ID             string = "app"
    Layout         func(ex *web.Context, component string, mount view.Node) view.Node
    Share          func(ex *web.Context) (S, error)
    ErrorPage      string
    EncryptHistory bool
}

type Page[P any] struct {
    Component      string
    Props          P
    Status         int
    EncryptHistory bool?
}

type When = protocol.When
const (
    Regular  = protocol.Regular
    Always   = protocol.Always
    Optional = protocol.Optional
    Deferred = protocol.Deferred
)

type Merge = protocol.Merge
const (
    Replace = protocol.Replace
    Append  = protocol.Append
    Prepend = protocol.Prepend
    Deep    = protocol.Deep
)

type Once = protocol.Once
type Scroll = protocol.Scroll

type Lazy[T any] struct {
    Load    func(ctx context.Context) (T, error)
    When    When
    Group   string
    Merge   Merge
    At      string
    MatchOn []string
    Once    Once?
    Scroll  Scroll?
    Rescue  bool
}

func (p Lazy[T]) Rule() protocol.Rule
func (p Lazy[T]) Encode(ctx context.Context, out *bytes.Buffer) error

type Value[T any] struct {
    Value   T
    Always  bool
    Merge   Merge
    At      string
    MatchOn []string
    Once    Once?
    Scroll  Scroll?
}

func (p Value[T]) Rule() protocol.Rule
func (p Value[T]) Encode(ctx context.Context, out *bytes.Buffer) error

type Failure struct {
    Status  int32  `json:"status"`
    Code    string `json:"code"`
    Message string `json:"message"`
}

type Target struct {
    Method  string
    Pattern string
}

func Render[S, P any](ex *web.Context, app *App[S], page Page[P]) (web.Reply, error)
func Route[S, In any](r *web.Router, app *App[S], target Target, h func(ex *web.Context, in In) (web.Reply, error))
func Handle[S any](r *web.Router, app *App[S], target Target, h web.Handler)
func Location(ex *web.Context, to string) web.Reply
func Flash[V any](ex *web.Context, key string, value V) error
func ClearHistory(ex *web.Context)
func PreserveFragment(ex *web.Context)

var ErrOutsideRoute = protocol.ErrOutsideRoute
var ErrCarryTooLarge = protocol.ErrCarryTooLarge
var ErrEncode = protocol.ErrEncode
```

Use `inertia.Once` and `inertia.Scroll` directly. Applications do not import `protocol`.

| Type | Fields | Meaning |
|---|---|---|
| `Once` | `Key string`, `For time.Duration`, `Fresh bool` | Client cache key, lifetime and forced refresh |
| `Scroll` | `PageName string = "page"`, `Previous string?`, `Next string?`, `Current string?` | Query key and page identifiers |

## Requirements

### Registration

- `Route` and `Handle` MUST register `Target.Method` and `Target.Pattern` with `Router.MountRoute`.
- `Route` MUST expose the input schema to `Router.Routes`.
- `Route` MUST use `web.Bind` to read and check the input before the handler runs.
- `Handle` MUST accept a `web.Handler` without input binding.
- A nil layout or handler MUST cause a panic at registration.
- `App.ID` MUST match `^[A-Za-z][A-Za-z0-9_-]*$`.
- An invalid ID MUST cause a panic at registration.
- The application MUST NOT change `App` after registration.
- The route MUST treat a nonempty `X-Inertia` header as a visit.
- Each route reply MUST include `X-Inertia` exactly once in `Vary`.
- The route MUST keep other values of `Vary`.

### Version

- For a `GET` visit, the route MUST compare `X-Inertia-Version` with `App.Version`.
- The route MUST use an empty string for a missing version header.
- If the versions differ, the route MUST return 409 before validation or handler execution.
- This reply MUST set `X-Inertia-Location` to the request path and query.
- This reply MUST set `X-Inertia-Version` to `App.Version`.
- This reply MUST NOT contain `X-Inertia` or a body.
- For other methods, the route MUST ignore version differences.

### Page

- A handler MUST return the reply from `Render` unchanged.
- `Page.Component` MUST have a nonempty name.
- `Render` MUST write `component`, `props`, `url` and `version` in this order.
- `url` MUST contain the request path and query, including a trailing slash.
- `Render` MUST omit empty metadata members.
- `Render` MUST use `Page.Status`, or 200 for zero.
- `Page.EncryptHistory` MUST override `App.EncryptHistory` when present.
- `Render` MUST write `encryptHistory`, `clearHistory` and `preserveFragment` only when true.
- `Render` MUST escape `<`, `>` and `&` as `\u003c`, `\u003e` and `\u0026` in JSON.
- For a visit, `Render` MUST return the page as `application/json` with `X-Inertia: true`.
- For other requests, `Render` MUST return the document from `Layout` as `text/html; charset=utf-8`.
- `Layout` MUST include the supplied mount node in the document body.
- The mount node MUST contain the page JSON in `<script data-page="ID" type="application/json">`.
- The empty element `<div id="ID">` MUST follow the script.

### Prop selection

- The application MUST use structs for page and shared props.
- Each visible prop field MUST have a `json` tag with a name.
- The compiler MUST reject a missing tag, an empty name or an options-only tag such as `json:",omitempty"`.
- `Render` MUST omit a field with the tag `-`.
- A prop value MUST implement `json.Marshaler` or use a supported underlying type: a string, a Boolean, a signed or unsigned integer other than `uintptr`, a float, a slice of these scalar types or `map[string]string`.
- The encoder MUST follow the [collection encoding rules](inertia-internal-protocol.md) for JSON methods, nil values and byte slices. It MUST return `ErrEncode` for unsupported types and nonfinite numbers.
- A page field MUST replace a shared field of the same name before `Load` runs.
- `sharedProps` MUST list the shared fields that the page did not replace.
- `Render` MUST call `Share` after it processes the page fields.
- `Render` MUST call each selected `Load` with `ex.Ctx()` in field order.
- A full visit MUST NOT load an `Optional` or `Deferred` prop.
- A full visit MUST list each deferred prop under its group in `deferredProps`.
- An empty group name MUST select the `default` group.
- A visit MUST select a partial reload only when `X-Inertia-Partial-Component` matches the component.
- With `X-Inertia-Partial-Data`, a partial reload MUST select only the listed names.
- Without that header, a partial reload MUST select all props.
- A partial reload MUST remove the names in `X-Inertia-Partial-Except` from that selection.
- An `Always` prop MUST ignore both selection headers.
- A dot path MUST select its first segment in full.
- A partial reload MUST NOT contain `deferredProps`.
- If a rescued deferred load fails, `Render` MUST omit the prop and list its name in `rescuedProps`.
- This failure MUST NOT change the page status.

### Merging and caching

- `Append`, `Prepend` and `Deep` MUST select `mergeProps`, `prependProps` and `deepMergeProps`, respectively.
- A nonempty `At` MUST extend the merge path by `.` and that value.
- `matchPropsOn` MUST list each `MatchOn` entry after the prop name and a dot.
- A name in `X-Inertia-Reset` MUST have no merge label.
- `onceProps` MUST use `Once.Key` or, for an empty key, the prop name.
- `expiresAt` MUST contain the render time plus `For` in milliseconds, or null for zero.
- A full visit MUST skip cached keys in `X-Inertia-Except-Once-Props` unless `Fresh` or `Always` applies.
- A partial reload MUST ignore `X-Inertia-Except-Once-Props`.
- Each `scrollProps` entry MUST contain `pageName`, `previousPage`, `nextPage`, `currentPage` and `reset`.
- The scroll merge path MUST end in `.data` unless `At` specifies another path.
- For scroll props, `X-Inertia-Infinite-Scroll-Merge-Intent` values `prepend` and `append` MUST override the configured merge direction.
- Without either intent, a scroll prop MUST keep an explicit `Prepend` or `Deep`. The default MUST be `Append`.
- `reset` MUST be true when `X-Inertia-Reset` lists the scroll prop.

### Errors and flash

- For a visit other than `GET` or `HEAD`, field errors MUST cause a 303 redirect.
- This redirect MUST use the same-origin `Referer` path and query, or `/` without a safe target.
- The next page MUST contain the first message for each field in `props.errors`.
- With `X-Inertia-Error-Bag`, `props.errors` MUST contain those messages under the specified name.
- Without errors, `props.errors` MUST contain an empty object.
- An explicit `errors` prop MUST replace the validation errors.
- `Flash` MUST set `flash[key]` on the next page that `Render` produces, including a page in the same request. A later value for the same key MUST replace the earlier value.
- `Render` MUST omit `flash` when empty.
- `ClearHistory` and `PreserveFragment` MUST set their flags on that page only.
- Redirects and version conflicts MUST preserve unread flash, field errors and history flags.
- A prefetch MUST NOT read or delete the carry cookie.
- The carry cookie MUST use `__Host-spira-inertia`, `Path=/`, `Secure`, `HttpOnly`, `SameSite=Lax` and `Max-Age=300`.
- The next page MUST delete a consumed or invalid cookie.
- Applications MUST NOT use the unsigned carry cookie to authorize operations.

### Redirects

- On visits, an ordinary same-origin redirect with a fragment MUST become a 409 reply with `X-Inertia-Redirect`, except on prefetch. Explicit `Location` replies take precedence.
- On visits, a redirect to a [different authority](inertia-internal-protocol.md#errors-and-redirects) MUST return 409 with `X-Inertia-Location`, even with a fragment.
- On visits, `Location` MUST request a full navigation with 409 and `X-Inertia-Location`.
- On other requests, `Location` MUST return a 303 redirect.
- On visits, a remaining 301 or 302 after `PUT`, `PATCH`, `DELETE` or `QUERY` MUST become 303.
- The route MUST leave other schemes for `web` to reject.

### Precognition

- The route MUST check the version of a `GET` visit before validation.
- If validation returns an error without field messages, the route MUST return that error to `web`.
- Unless the route returns a version conflict, `Precognition: true` MUST select validation without running the handler.
- Such replies MUST set `Precognition: true` and add `Precognition` to `Vary`.
- With `Precognition-Validate-Only`, the route MUST keep errors only for the listed fields.
- Without remaining field errors, successful validation MUST return 204 with `Precognition-Success: true`.
- With remaining field errors, the route MUST return 422 with an `errors` object.

### Error page

- With `ErrorPage` set, the route MUST render handler errors for visits, `GET` and `HEAD`.
- The route MUST leave status codes below 400 and status 499 to `web`.
- The error page MUST use `web.StatusOf` for the reply status and `error.status`.
- `error.code` and `error.message` MUST come from `fault.Public`.
- The page MUST NOT include the cause text.
- If the error page fails, the route MUST return the original error to `web`.
- A stage error MUST go to `web` unchanged.

### Code table

| Code | Kind | Message |
|---|---|---|
| `inertia.outside_route` | internal | internal error |
| `inertia.carry_too_large` | internal | internal error |
| `inertia.encode_failed` | internal | internal error |

## Errors

- `ErrOutsideRoute`: `Render` or `Flash` ran outside an Inertia route.
- `ErrCarryTooLarge`: the encoded carry exceeds 4000 bytes.
- `ErrEncode`: the component name is empty, a prop is invalid or JSON encoding failed.
- `inertia: prop <name>: <cause>`: a selected load failed without rescue.
- `inertia: share: <cause>`: `Share` failed.
- `inertia: render layout: <cause>`: the document render failed.
- `inertia: App.Layout is nil`, `inertia: handler is nil` and `inertia: App.ID %q is not a valid element id` are registration panics.

## Proof

- `TestInertiaCorpus` compares real routes with the upstream cases in `wire/inertia.jsonl`.
- `TestFirstVisitDocumentHoldsThePageScriptBeforeTheMount` and `TestPagePropsCannotCloseTheScriptElement` check the HTML form and escaping.
- `TestVisitGetsJSONWithInertiaHeader` checks the input schema, handler input and page reply.
- `TestEveryReplyVariesOnXInertia` checks cache separation for pages, redirects, conflicts, faults and problems.
- `TestStaleVersionGetIsAConflictAndSkipsTheHandler` and `TestNonGetWithStaleVersionRuns` check the version rule.
- `TestVisitsOverHTTP2` and `TestVisitsOverHTTP3` check a page and a version conflict on each transport.
- `TestRedirectsFollowTheVisitRules` and `TestLocationRequestsFullNavigationOnlyOnVisits` check status and target headers.
- `TestLocationWithFragmentRequestsFullNavigationOnVisits` checks full navigation on visits and prefetches.
- `TestScrollMergePrecedence` checks client overrides, configured merge rules and resets.
- `TestPartialReloadSelectsOnlyAndExcept` and `TestPagePropReplacesSharedProp` detect unwanted loads.
- `TestDeferredOptionalOnceScrollMetadata` and `TestRescuedDeferredPropIsLeftOutWithStatus200` check metadata and failed loads.
- `TestValidationErrorsGoBackToTheForm` and `TestPrecognitionNeverRunsTheHandler` check form errors and handler isolation.
- `TestFlashSurvivesRedirectsAndVersionConflicts` and `TestHistoryFlagsOnlyWhenTrue` check one-use data and flag overrides.
- `TestErrorPageRendersHandlerFaultsWithoutCause` and `TestStageErrorsBypassTheErrorPage` check the error boundary.
- `TestInvalidRegistrationPanicsBeforeMount` checks the registration preconditions.
- `TestFaults` checks the code table. The other tests in `faults_test.lgo` check failure paths and disclosure.

## Not in scope

- Server-side component rendering, live props and big-integer preservation.
- Nested prop selection. A dot path selects the full top-level value.
- Top-level `T?` props. Use option fields inside a tagged JSON record instead.
- More than one message per field or more than one stored error bag.
- Multipart uploads. `web.Bind` does not read multipart forms.
- CSRF tokens. Use `auth.CrossOrigin` for unsafe requests.

## Stabilization contracts (#79)

- `HEAD` requests are exempt alongside prefetch: they neither consume nor expire pending Inertia carry, flash, or validation cookies, preserving them for the next body-bearing `GET`.

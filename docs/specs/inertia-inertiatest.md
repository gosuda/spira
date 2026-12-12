# inertia/inertiatest

Package `inertiatest` builds Inertia test requests and decodes Inertia replies for application tests.

## Interface

```lgo
type Page struct {
	Component        string
	Props            map[string]jsontext.Value
	URL              string
	Version          string
	SharedProps      []string
	MergeProps       []string
	PrependProps     []string
	DeepMergeProps   []string
	MatchPropsOn     []string
	DeferredProps    map[string][]string
	RescuedProps     []string
	OnceProps        map[string]jsontext.Value
	ScrollProps      map[string]jsontext.Value
	Flash            map[string]jsontext.Value
	EncryptHistory   bool
	ClearHistory     bool
	PreserveFragment bool
}

type Headers struct {
	Version      string
	Component    string
	Only         []string
	Except       []string
	Reset        []string
	ErrorBag     string
	ExceptOnce   []string
	Prefetch     bool
	Precognition bool
	ValidateOnly []string
}

func Visit(method string, target string, h Headers) *http.Request
func Read(t *testing.T, rec *httptest.ResponseRecorder) Page
func Prop[T any](t *testing.T, p Page, name string) T
```

## Requirements

- `Visit` MUST set `X-Inertia: true` and every non-empty header from `Headers`.
- `Read` MUST fail the test when `Vary` lacks `X-Inertia`.
- `Read` MUST fail the test when a JSON visit reply lacks `X-Inertia: true`.
- `Read` MUST fail the test when a first visit lacks `script[data-page][type="application/json"]`.
- `Read` MUST fail the test when the page script text holds `<`.
- `Read` MUST fail the test if no matching mount ID follows the page script.
- `Prop` MUST fail the test when `name` is absent or does not decode into `T`.

## Proof

- `TestVisitSetsProtocolHeaders` checks every protocol header set by `Visit`.
- `TestReadJSONVisitAndProp` and `TestReadFirstVisitHTML` check valid JSON and HTML replies.
- `TestReadFailsOnMissingVary`, `TestReadFailsOnMissingXInertiaHeader`, `TestReadFailsOnMissingPageScript`, and `TestReadFailsOnUnescapedAngleBracketInScript` prove each protocol failure check.
- `TestReadFailsOnMissingOrMismatchedMount` checks a missing mount, a different ID and a mount before the script.
- `TestPropFailsOnMissingOrWrongType` proves missing and mistyped prop failures.

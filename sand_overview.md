# Sand Language Overview

Sand is a DSL for automating business processes at financial, healthcare, and insurance companies reliably in production. It does this through browser automation and data transformation primitives.

# Type System
**Primitive:**
- `text`: double-quoted strings (`"hello"`)
- `prompt`: backtick strings (`` `hello @name` ``). `text` is assignable to `prompt`; use `cast(type text, @prompt_var) -> @my_text` to convert `prompt` to `text`.
- `bool`
- `int`: whole numbers (e.g., `10`, `1_000_000`)
- `decimal`: decimal numbers for precision (e.g., `10.5`, `1_234.56`)
- `float`: floating-point numbers with `f` suffix (e.g., `10.5f`, `1_234.56f`)
- `json`
- `any`

**Special:**
- `file`: reference to a file
- `interface`: reference to a UI generated at runtime

**Record:**
Named record types must be declared at the top level. Their names must be unique and are nominally typed.
```sand
type Address { 
  street: text
  city: text
  state: text
  zip: text
}
```

**List**:
- simple: `[]text`, `[]bool`, `[]int`
- named record: `[]User`
- anonymous record: `[]{ name: text, age: int }`
- index access: `@list[0] -> @first` returns `?T` (optional)
- slice access: `@list[1:3] -> @slice` returns `[]T`

**Optional**:
Prefix `?` makes a type optional. Works with any type:
- primitive: `?text`
- record: `?User`
- list: `?[]text`
- list of optional texts: `[]?text`

Record fields can be optional:
```sand
type User {
  name: text
  email: ?text
  address: ?Address
}
```

Chained optional field access auto-unwraps — no special syntax needed to access through optional fields:
```sand
// @user.address is ?Address, @city is ?text
@user.address.city -> @city
```

**Null Values:**
Use `null` for null values in records. The `optional(type T)` and `cast(type ?T, @value)` builtins are statements that assign to variables:
```sand
optional(type text) -> @null_error
cast(type ?Address, @address) -> @opt_address
return _{ error: null, address: @opt_address }
```

**Deprecated**:
- `table`: special type of record representing tabular data; deprecated in favor of record lists, which have stronger typing. In codebases already using `table`, continue using it for consistency.

# Variables
Global variables are not supported; all variable assignment must happen within a function. Variables must be prefixed with `@`.

Sand variables are immutably referenced. Variable shadowing is supported.
```sand
"hello world" -> @my_var
"hello universe" -> @my_var
true -> @my_bool
10 -> @my_int
1_000_000 -> @my_large_int  // underscores for readability
10.5 -> @my_decimal // should be used for any kind of financial application
1_234.56f -> @my_float  // 'f' suffix for float type
[]text{"a", "b"} -> @my_text_list
```

Record variables can be spread and have properties assigned to new variables.
```sand
User {
  name: "Momo",
  username: "momotwice",
  email: "momo@twice.kr"
} -> @user

User {
  ..@user,
  email: "momo@jyp.kr"
} -> @user_with_new_email

@user.username -> @my_username
```

# Math Expressions

Arithmetic operators: `+`, `-`, `*`, `/`, `%`, `**` (exponentiation)

**Operands must be the same numeric type** — only `int` with `int`, `decimal` with `decimal`, or `float` with `float`:
```sand
10 + 5 -> @sum           // int only with int
10.5 + 2.5 -> @total     // decimal only with decimal
10.5f + 2.5f -> @result  // float only with float
2 ** 3 -> @power         // exponentiation
```

Use `decimal` for financial calculations. Comparisons (`<`, `>`, `<=`, `>=`) also require matching numeric types.

# Functions
**Types of Functions:**
- `fn`: Normal function
- `page_fn`: Function that inherits page context from the caller
- `test`: Test (not callable and takes no arguments)
- `external`: FFI for TypeScript
- `react`: FFI for React TSX

Only top-level function declarations are supported. They must all be uniquely named. They can return a single or no value.

**Function Declarations:**
```sand
// no return
fn mark_complete(@task_id: text) {
  ...
}

// primitive return
fn get_age_for_user(@user: User) -> int {
  return @user.age
}

// anonymous record return
fn upload_report() -> { success: bool, url: text } { 
  ...
  return _{ success: true, url: "https://report.withforge.com" }
}

// named record return
fn compute_eligibility(@user: User) -> Eligibility { 
  ...
  return Eligibility{
    is_eligible: true,
    user_id: "user_123",
    computed_at_timestamp: 1234567890
  }
}

// page function
page_fn enter_address_info(@address: Address) {
  set_input "user address input" to `the street address in @address`
}

// test with code assert
test ineligible_user {
  ...
  compute_eligibility(@user) -> @eligibility
  assert_with_code `@eligibility the user is ineligible`
}
```

**Navigation Scope:**
A `page_fn` must only be called after a `navigate`, so that there is page context to inherit.
```sand
page_fn extract_user_bio() -> text {
  click `view bio`
  page_gen_with_code(type text, `user bio`) -> @bio
  return @bio
}
fn main() {
  navigate "https://some-user.withforge.com"
  extract_user_bio() -> @bio
  ...
}
```

**Function Calls:**
```sand
// positional arg
send_message(@message)

// named arg
send_message(content=@message)

// capture return value
get_user(@id) -> @user

// discard return value
send_notification(@user) -> _

// inline array of anon record arg
process([]{ id: int }{_{ id: 1 }, _{ id: 2 }})
```

**External Functions:**
TypeScript FFI via `external` declarations. Return type must be `json`, `text`, or `table`.
```ts
// get_users.ts
export function getUsers(team) { ... }
```

```sand
external get_users(@team: text) -> json
  from "./get_users.ts" "getUsers"

fn main() {
  ...
  get_users(@team) -> @users_json
}
```

**React Functions:**
React TSX FFI via `react` declarations. Returns `interface`. Calls MUST use `render` statement.
```tsx
// my_file.tsx
export function MyComponent(props: { title: string }) {
  return <div><h1>{title}</h1></div>
}
```

```sand
react build_my_interface(@title: text) -> interface
  from "./my_file.tsx" "MyComponent"

fn main() {
  render build_my_interface(@title) -> @my_interface
}
```

# Text Interpolation
Text literals (`text` type) use double quotes. For interpolation, use backticks (`prompt` type).
```sand
post_message("hello world")    // text
post_message(`hello @username`) // prompt
```

# Prompt Stability
Variable names in prompts affect LLM cache keys. Use labels to decouple:
```sand
gen(type text, `
  Summarize {{content: @article.content}}.
  The key points from {{content}} are:
`) -> @summary
```

`{{content: @expr}}` defines the label, `{{content}}` reuses it within the same prompt. Renaming `@article.content` won't bust cache if the label stays the same.

# Web Automation Primitives
```sand
navigate "https://google.com"
navigate `@target_url`
click "the black search button"

click_download "the download report button" -> @report_file
// @report_file is type "file"

set_input "the top search bar" to "berkshire stock picks"
set_dropdown "user settings" to "view history"
key_press "enter"
```

# AI Content Generation Primitives
- `gen`: generate structured data using LLM
- `gen_with_code`: generate structured data using code produced by an LLM
- `page_gen`: `gen` with browser page context
- `page_gen_with_code`: `gen_with_code` with browser page context

```sand
// mock data
gen(type []User, `a list of 5 fake users`) -> @users

// data processing
gen_with_code(type int, `the highest age from {{ candidates: @final_users }}`) -> @highest_age

// data extraction from page
page_gen_with_code(type []Article, "The first 5 articles") -> @articles

// content summarization of page
page_gen(type text, "Friendly summary of the user's dispute status") -> @summary

// gen with model override
gen(type text, `fake username`, "gemini-2.5-pro") -> @username
```

Use `_with_code` for deterministic operations (math, filtering, counting) and when source data is structured (DOM, JSON, records, tables) — code extracts via field access.
Use plain `gen` for unstructured content (OCR text, prose, summaries) — no structure for code to grab, LLM interprets meaning directly. Note: `open @pdf { ... }` uses OCR so must use plain `gen`.

**Deprecated:**
- `extract_(text|table|...)`: use `page_gen` and `page_gen_with_code` instead
- `gen_(text|bool|...)`: use `gen` and `gen_with_code` instead

# JavaScript Primitives
**`js`**: Execute JavaScript — for API calls, data transformation. Returns `json`, use `cast` for Sand types. 
```sand
// Use IIFE for async
js %{
  (async () => {
    const response = await fetch(url);
    return await response.json();
  })()
}% -> @data
cast(type { success: bool }, @data) -> @typed_data
```

**`page_script`**: Browser-context JavaScript (`document`, `window`) — for scrolling, DOM mutations. Returns `json`.
```sand
page_script %{
  const content = await document.querySelector('.el')?.textContent;
  return content
}% -> @text
cast(type text, @text) -> @typed_text

// Inline JS expression casting
excel_to_csvs(@excel_file) -> @csv_results

// @csv is text
cast(type text, %{csv_results[0].csv}%) -> @csv
```

**Variable Access:**
Sand variables are accessed in JS blocks without `@`. Primitives (text, bool, records) work directly.
```sand
gen(type User, `a fake user`) -> @user
gen(type bool, `is {{email: @user.email}} valid?`) -> @valid
js %{ return valid ? user.email.toLowerCase() : "invalid" }% -> @result
```

`json` values have `.value` field:
```sand
js %{ return {some_key: "some_value"}; }% -> @json_var
js %{ return json_var.value.some_key; }% -> @name
```

`table` values have `.headers`/`.rows`:
```sand
gen(type table, `some table data`) -> @table_var
js %{
  const filteredRows = table_var.rows.filter(r => parseInt(r[1]) > 25)
  return {
    type: "TableValue",
    headers: table_var.headers,
    rows: filteredRows
  };
}% -> @filtered
```

**Deprecated:**
- `js_(table|text|bool)`: use `js` with `cast` instead or a `gen`/`gen_with_code`

# Assertions
Stops execution with error if condition is false. Useful for validation and tests.
```sand
assert `@transactions has a purchase from california`
assert_with_code `column names of @new_row are "Step" and "Evaluation".`
assert_with_page `@user_name has an entry in the search results`
```

# Builtins
```sand
// dev
fn log(@value: any)

// excel/csv
fn excel_to_csvs(@excel: file) -> []{ sheet_name: text, csv: text }
fn csvs_to_excel(@csvs: []{ sheet_name: text, csv: text }, @filename: text = "output.xlsx") -> file
fn csv_to_table(@csv: text) -> table
fn table_to_csv(@table: table) -> text
// e.g.
click_download "download file btn" -> @excel_file
excel_to_csvs(@excel_file) -> @csvs

// read file from fs
fn read_file(@path: text, @flag: text = "r", @encoding: text = "utf-8") -> file
// e.g.
read_file("/Users/momo/Documents/notes.pdf") -> @pdf

// split pdf into file list of pages; use for pdfs >20 pages to avoid context limits with gen in an open block
fn pdf_to_pages(@pdf: file) -> []file
// e.g.
pdf_to_pages(@pdf) -> @pdf_pages

// type utilities
fn identity(type T, @value: T) -> T
fn optional(type T) -> ?T
fn required(type T, @value: ?T) -> T
fn is_null(type T, @value: ?T) -> bool

// runtime context
fn run_ctx() -> { run_id: text, invocation_id: text }

page_fn page_current_url() -> text
page_fn page_screenshot(@filename: text = "page_screenshot.jpg") -> file

fn sleep(@ms: int)

fn range(@from: int, @to: int, @step: int = 1) -> []int
// e.g.
range(0, 5) -> @nums // [0, 1, 2, 3, 4]

fn text_to_file(@text: text, @filename: text = "file.txt") -> file
fn zip_files(@files: []file) -> file

page_fn page_file_upload(@file: file, @target: prompt_block = "file upload input", @filename: ?text = null)
// e.g.
page_file_upload(@my_file, "the file input button")

page_fn onedrive_file_download() -> file

fn load_snapshot(type T, @snapshot_id: text) -> T
fn assert_snapshot_eq(type T, @snapshot_id: text, @value: T)

fn interface_to_pdf(@interface: interface) -> file
```

# Comments
Comments must be on their own line.
```sand
// Example comment
```

Directives are also supported which alter behavior (prefixed with `#`):
```sand
// #model gemini-2.5-pro
gen_table(`mock table with name and age row`)
// model directive is only used for legacy gen_(text|table|...). For the new gen builtins pass model overrides as parameter instead.

// #batch_size 5
pfor @item in @items {
  process(@item)
}

// tag directive makes param searchable in run history
fn process_user(
  // #tag
  @user_id: text
) { ... }

// #inject_secret "my_api_key"
js %{
  (async () => {
    const key = Runtime.secrets['my_api_key'];
    const res = await fetch("https://api.example.com/data", {
      headers: { "Authorization": `Bearer ${key}` }
    });
    return await res.json();
  })()
}% -> @result
```

# Control Flow
Loop iterations have runtime overhead. Preprocess data with `gen_with_code` to minimize iterations when possible.

```sand
for @item in @list { ... }
for @row in @table { ... }
for @item, @index in @list { ... }
pfor @item in @list { ... } // parallel; default batch size is 5
pfor @row in @table { ... }

// range loop (iterate 0..9); must use intermediate var
range(0, 10) -> @nums
for @i in @nums { ... }

// while/if conditions: bool variable, prompt, or comparison expression
while @cond { ... }
while `@page has a next button` { ... }
if @bool { ... } else if @bool { ... } else { ... }
if `@order.status is cancelled` { ... }

// comparison operators supported on ints: ==, !=, <, >, <=, >=
if @index == -1 { ... }
if @count > 0 { ... }

// negation
if !@is_valid { ... }

async { ... }  // non-blocking; independent blocks run in parallel, dependency-aware
```

**Emit pattern** — collect values from a loop into a list.

```sand
for @address in @addresses {
  emit @address.city
} -> @cities  // []text

pfor @url in @urls {
  navigate `@url`
  page_gen(type text, `the page title`) -> @title
  emit @title
  page_gen(type text, `the page subtitle`) -> @subtitle
  // Emitted values from the same block must all be the same type
  emit @subtitle
} -> @titles  // []text

for @user in @users {
  emit_each @user.addresses  // flat map
} -> @all_addresses // []Address
```

**Stateful loop** — maintain and update state across iterations.

```sand
loop 0 -> @count {
  if @count >= 10 {
    break @count
  }
  continue @count + 1
} -> @result  // @result is 10
```

- `loop <initial> -> @state { ... }` starts with initial value
- `continue <value>` updates state and continues
- `break <value>` exits loop with final value
- `-> @result` captures the value from `break`

**Metatable** - implicitly collect values from a `pfor` into a `table`. Each iteration's assigned variables become columns. Deprecated but should still use in legacy codebases for consistency.

```sand
pfor @row in @rows {
  js %{ row["date"] }% -> @date_json
  cast(type text, @date_json) -> @date
  is_local_area_code(@row.area_code, @row.city) -> { @is_local }
  if `@is_local is false` {
    check_state_mapping(@row.state) -> { @state_match }
  }
} -> @result_table // table with columns: date, is_local, state_match
```

**Control statements:**
- `break`, `continue` — loop control
- `return` — exit function
- `exit "reason"` — exit execution
- `exit_error "msg"`, `exit_cancel "msg"` — exit with error/cancellation
- `queue fn()` — queue function for later execution
- `queue fn() _{ queue_name: "Queue Name", tags: _{ key: "value" } }` — queue with options

**Open statement** — open a file/context for operations:
```sand
click_download "download button" -> @pdf_file
open @pdf_file {
  // must use plain gen to access file contents within open block
  gen(type text, `the content of the PDF`) -> @content
  gen(type text, `summary of the PDF content`) -> @content_summary
}
```

# Examples

## Large PDF Extraction
Split large PDFs into pages and process in parallel.

```sand
type TocEntry { section: text, title: text, page: int }

fn extract_toc() -> []TocEntry {
  read_file("/Users/momo/doc.pdf") -> @pdf
  pdf_to_pages(@pdf) -> @pages
  // slice to likely contain TOC
  @pages[0:25] -> @pages_to_scan

  // #batch_size 50
  pfor @page, @index in @pages_to_scan {
    open @page {
      gen(type bool, `Is this a table of contents page?`) -> @is_toc
    }
    emit _{ page_index: @index, is_toc: @is_toc }
  } -> @scan_results

  gen_with_code(type []int, `page_index values from @scan_results where is_toc is true`) -> @toc_indices

  pfor @idx in @toc_indices {
    @pages[@idx] -> @page_opt
    required(type file, @page_opt) -> @page
    open @page {
      gen(type []TocEntry, `Extract all table of contents entries.`) -> @entries
    }
    // emits must be at top level of pfor
    emit_each @entries
  } -> @all_entries

  return @all_entries
}
```

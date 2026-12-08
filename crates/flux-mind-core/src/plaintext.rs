//! Conversion between the line based plaintext format and the mind-elixir data
//! model.
//!
//! Ported from
//! `vendor/mind-elixir/src/utils/plaintextToMindElixir.ts` and
//! `vendor/mind-elixir/src/utils/mindElixirToPlaintext.ts`.
//!
//! The plaintext format is a line based outline:
//!
//! ```text
//! - Root Node
//!   - Child Node 1
//!     - Child Node 1-1 {"color": "#e87a90", "fontSize": "18px"}
//!     - Child Node 1-2 [^id2]
//!     - }:2 Summary of first two nodes
//!   - > [^id2] <-Bidirectional Link-> [^id3]
//! ```
//!
//! * every node line starts with an optional indentation and a `- ` marker;
//! * the indentation of a line defines its depth, the *number of leading
//!   whitespace characters* — not the visual column;
//! * a trailing `{...}` block is the style of the node, a trailing `[^id]` is
//!   its reference id;
//! * a line whose content starts with `>` is an arrow, a line whose content
//!   starts with `}` is a summary;
//! * `>` and `}` inside a topic are escaped with a backslash.

use crate::model::{Arrow, Delta, MindElixirData, NodeObj, NodeStyle, Summary, Uid};
use std::collections::{HashMap, HashSet};
use std::fmt;

/// Errors raised while parsing the plaintext format.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlaintextError {
    /// The plaintext contains no node that could act as the root.
    ///
    /// Mirrors the JavaScript error
    /// `Failed to parse plaintext: no root node found`.
    NoRootNode,
}

impl fmt::Display for PlaintextError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PlaintextError::NoRootNode => {
                write!(f, "Failed to parse plaintext: no root node found")
            }
        }
    }
}

impl std::error::Error for PlaintextError {}

/// Whitespace as defined by JavaScript's `\s`.
///
/// The set is larger than the Unicode `White_Space` property: it also
/// contains the byte order mark `U+FEFF`.
fn is_js_whitespace(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

/// `String.prototype.trim` of JavaScript.
fn js_trim(text: &str) -> &str {
    text.trim_matches(is_js_whitespace)
}

/// Number of leading whitespace characters of a line.
///
/// Port of `getIndent`. The indentation is counted in *characters*, so a tab
/// counts as one level and two spaces count as two levels.
fn get_indent(line: &str) -> usize {
    line.chars().take_while(|c| is_js_whitespace(*c)).count()
}

/// Skips JavaScript whitespace starting at `pos`.
fn skip_whitespace(text: &str, mut pos: usize) -> usize {
    while pos < text.len() {
        let c = text[pos..].chars().next().unwrap();
        if !is_js_whitespace(c) {
            break;
        }
        pos += c.len_utf8();
    }
    pos
}

/// Removes the leading `-` marker of a node line and the whitespace behind it.
///
/// Port of `trimmed.replace(/^-\s*/, '')`. A line without a marker is
/// accepted as well — the marker is optional in the JavaScript parser.
fn strip_leading_marker(text: &str) -> &str {
    match text.strip_prefix('-') {
        Some(rest) => rest.trim_start_matches(is_js_whitespace),
        None => text,
    }
}

/// A parsed line of the plaintext format.
enum ParsedLine {
    /// A node line.
    Node {
        /// Topic of the node.
        topic: String,
        /// Reference id of the node (`[^id]`).
        ref_id: Option<String>,
        /// Style of the node (`{...}`).
        style: Option<NodeStyle>,
    },
    /// An arrow line.
    Arrow(Arrow),
    /// A summary line.
    Summary(String),
}

/// Parses one line of the plaintext format.
///
/// Port of `parseLine`.
fn parse_line(line: &str, id_gen: &mut dyn FnMut() -> Uid) -> ParsedLine {
    let trimmed = js_trim(line);
    let content = strip_leading_marker(trimmed);

    if let Some(rest) = content.strip_prefix('>') {
        // Only a line that matches the full arrow grammar is an arrow. A topic
        // that merely starts with `>` falls through and becomes a node.
        if let Some(arrow) = parse_arrow(js_trim(rest), id_gen) {
            return ParsedLine::Arrow(arrow);
        }
    } else if let Some(rest) = content.strip_prefix('}') {
        // Summary: `}:2 label` or `} label`.
        return ParsedLine::Summary(js_trim(rest).to_string());
    }

    let mut node_content = content.to_string();
    let mut style = None;

    // Extract the style. It has to be a valid JSON object with double quoted
    // keys; the block is matched from the end of the line.
    if let Some((start, end)) = find_style_block(&node_content) {
        let block = node_content[start..end].to_string();
        if let Some(parsed) = parse_style_object(&block) {
            style = Some(parsed);
            node_content = js_trim(&node_content[..start]).to_string();
        }
    }

    // Extract the reference id, also matched from the end of the line.
    let mut ref_id = None;
    if let Some((start, _end, id)) = find_ref_id(&node_content) {
        ref_id = Some(id);
        node_content = js_trim(&node_content[..start]).to_string();
    }

    ParsedLine::Node {
        topic: unescape_topic(&node_content),
        ref_id,
        style,
    }
}

/// Finds the trailing `{...}` style block of a line.
///
/// Port of `nodeContent.match(/\s*(\{[^}]+\})\s*$/)`. Returns the byte range
/// of the block.
fn find_style_block(text: &str) -> Option<(usize, usize)> {
    let trimmed = text.trim_end_matches(is_js_whitespace);
    if !trimmed.ends_with('}') {
        return None;
    }
    let close = trimmed.len() - 1;
    let head = &trimmed[..close];
    // The `{` has to be located behind the last `}` in front of the closing
    // brace, otherwise the block would contain a `}` itself.
    let open = match head.rfind('}') {
        Some(previous) => head[previous + 1..]
            .find('{')
            .map(|offset| previous + 1 + offset),
        None => trimmed.find('{'),
    }?;
    if open + 1 >= close {
        // `[^}]+` needs at least one character between the braces.
        return None;
    }
    Some((open, close + 1))
}

/// Parses a style block.
///
/// Port of `parseStyleObject`. The JavaScript implementation logs a warning
/// for invalid JSON; this port silently ignores the block instead of writing
/// to stderr.
fn parse_style_object(block: &str) -> Option<NodeStyle> {
    serde_json::from_str::<NodeStyle>(block).ok()
}

/// Finds the trailing `[^id]` reference of a line.
///
/// Port of `nodeContent.match(/\s*\[\^([\w-]+)\]\s*$/)`. Returns the byte
/// range of the reference and the reference id.
fn find_ref_id(text: &str) -> Option<(usize, usize, String)> {
    let trimmed = text.trim_end_matches(is_js_whitespace);
    if !trimmed.ends_with(']') {
        return None;
    }
    let close = trimmed.len() - 1;
    let head = &trimmed[..close];
    // Only the last `[` can start a valid reference: an earlier one would put
    // a `[` into the `[\w-]+` run.
    let open = head.rfind('[')?;
    if !trimmed[open + 1..].starts_with('^') {
        return None;
    }
    let run_start = open + 2;
    if run_start >= close {
        return None;
    }
    let run = &trimmed[run_start..close];
    if !run
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return None;
    }
    Some((open, close + 1, run.to_string()))
}

/// Parses `[^id]` at `pos`.
fn parse_ref_at(text: &str, pos: &mut usize) -> Option<String> {
    let bytes = text.as_bytes();
    if *pos >= bytes.len() || bytes[*pos] != b'[' {
        return None;
    }
    let mut index = *pos + 1;
    if index >= bytes.len() || bytes[index] != b'^' {
        return None;
    }
    index += 1;
    let start = index;
    while index < bytes.len()
        && (bytes[index].is_ascii_alphanumeric() || bytes[index] == b'_' || bytes[index] == b'-')
    {
        index += 1;
    }
    if index == start || index >= bytes.len() || bytes[index] != b']' {
        return None;
    }
    let id = text[start..index].to_string();
    *pos = index + 1;
    Some(id)
}

/// Reads a `[\d.-]+` token.
fn parse_number_token(text: &str, start: usize) -> Option<(String, usize)> {
    let bytes = text.as_bytes();
    let mut index = start;
    while index < bytes.len()
        && (bytes[index].is_ascii_digit() || bytes[index] == b'.' || bytes[index] == b'-')
    {
        index += 1;
    }
    if index == start {
        return None;
    }
    Some((text[start..index].to_string(), index))
}

/// Parses the optional `(x,y)` control point offset at `pos`.
fn parse_delta_at(text: &str, pos: &mut usize) -> Option<Delta> {
    let start = *pos;
    let mut cursor = skip_whitespace(text, start);
    if !text[cursor..].starts_with('(') {
        *pos = start;
        return None;
    }
    cursor += 1;
    let (x, next) = parse_number_token(text, cursor)?;
    if next >= text.len() || text.as_bytes()[next] != b',' {
        *pos = start;
        return None;
    }
    cursor = next + 1;
    let (y, next) = parse_number_token(text, cursor)?;
    if next >= text.len() || text.as_bytes()[next] != b')' {
        *pos = start;
        return None;
    }
    *pos = next + 1;
    Some(Delta {
        x: js_number(&x),
        y: js_number(&y),
    })
}

/// `Number(text)` of JavaScript for the restricted character set of the
/// plaintext format.
///
/// Returns `NaN` for a string that JavaScript would not accept as a number
/// either (`1-2`, `..`, `-`). `NaN` is serialized as `null`, exactly like
/// `JSON.stringify(NaN)`.
fn js_number(text: &str) -> f64 {
    let trimmed = js_trim(text);
    if !is_js_numeric_literal(trimmed) {
        return f64::NAN;
    }
    trimmed.parse::<f64>().unwrap_or(f64::NAN)
}

/// Returns `true` when the text is a valid JavaScript decimal literal.
fn is_js_numeric_literal(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut index = 0;
    if index < bytes.len() && (bytes[index] == b'+' || bytes[index] == b'-') {
        index += 1;
    }
    let mut integer_digits = 0;
    while index < bytes.len() && bytes[index].is_ascii_digit() {
        index += 1;
        integer_digits += 1;
    }
    let mut fraction_digits = 0;
    if index < bytes.len() && bytes[index] == b'.' {
        index += 1;
        while index < bytes.len() && bytes[index].is_ascii_digit() {
            index += 1;
            fraction_digits += 1;
        }
    }
    if integer_digits == 0 && fraction_digits == 0 {
        return false;
    }
    index == bytes.len()
}

/// Parses the tail of an arrow: an optional control point offset followed by
/// the `[^id]` of the target node.
fn parse_arrow_tail(text: &str) -> Option<(String, Option<Delta>)> {
    let mut pos = 0;
    let delta = parse_delta_at(text, &mut pos);
    pos = skip_whitespace(text, pos);
    let id = parse_ref_at(text, &mut pos)?;
    if pos != text.len() {
        return None;
    }
    Some((id, delta))
}

/// Parses an arrow definition.
///
/// Port of `parseArrow`. Supported forms:
///
/// ```text
/// [^id1] <-label-> [^id2]          bidirectional
/// [^id1] >-label-> [^id2]          unidirectional
/// [^id1] (1,2) <-label-> (3,4) [^id2]
/// ```
fn parse_arrow(content: &str, id_gen: &mut dyn FnMut() -> Uid) -> Option<Arrow> {
    let mut pos = 0;
    let from = parse_ref_at(content, &mut pos)?;
    pos = skip_whitespace(content, pos);
    let delta1 = parse_delta_at(content, &mut pos);
    pos = skip_whitespace(content, pos);

    let bidirectional = if content[pos..].starts_with("<-") {
        pos += 2;
        true
    } else if content[pos..].starts_with(">-") {
        pos += 2;
        false
    } else {
        return None;
    };

    // The label of the JavaScript regular expression is greedy, so the last
    // `->` that still allows a valid tail wins.
    let candidates: Vec<usize> = content[pos..]
        .match_indices("->")
        .map(|(offset, _)| pos + offset)
        .collect();
    for arrow_end in candidates.iter().rev() {
        if let Some((to, delta2)) = parse_arrow_tail(&content[arrow_end + 2..]) {
            let label = js_trim(&content[pos..*arrow_end]).to_string();
            return Some(Arrow {
                id: id_gen(),
                label,
                from,
                to,
                delta1,
                delta2,
                bidirectional: if bidirectional { Some(true) } else { None },
                style: None,
                metadata: None,
            });
        }
    }
    None
}

/// Parses a summary definition.
///
/// Port of `parseSummary`. The count is either given explicitly (`}:2 label`)
/// or derived from the number of siblings. The summary always covers the last
/// `count` siblings.
fn parse_summary(
    content: &str,
    siblings: usize,
    parent_id: &str,
    id_gen: &mut dyn FnMut() -> Uid,
) -> Option<Summary> {
    let (count, label) = match parse_summary_count(content) {
        Some(parsed) => parsed,
        None => (siblings, js_trim(content).to_string()),
    };
    if siblings == 0 || count == 0 {
        return None;
    }
    let taken = count.min(siblings);
    Some(Summary {
        id: id_gen(),
        label,
        parent: parent_id.to_string(),
        start: siblings - taken,
        end: siblings - 1,
        style: None,
    })
}

/// Parses the `:count label` prefix of a summary.
fn parse_summary_count(content: &str) -> Option<(usize, String)> {
    let rest = content.strip_prefix(':')?;
    let digits_len = rest.len() - rest.trim_start_matches(|c: char| c.is_ascii_digit()).len();
    if digits_len == 0 {
        return None;
    }
    let digits = &rest[..digits_len];
    let after = &rest[digits_len..];
    // The count has to be followed by at least one whitespace.
    let whitespace = after.len() - after.trim_start_matches(is_js_whitespace).len();
    if whitespace == 0 {
        return None;
    }
    let count = digits.parse::<u64>().unwrap_or(u64::MAX);
    Some((count as usize, after[whitespace..].to_string()))
}

/// Escapes a topic so that it survives the line based format.
///
/// Port of `escapeTopic`. Backslashes and line breaks are escaped, and a
/// leading `>` or `}` is escaped so that the line is not read as an arrow or
/// a summary.
pub fn escape_topic(topic: &str) -> String {
    let mut escaped = String::with_capacity(topic.len() + 8);
    let mut chars = topic.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\\' => escaped.push_str("\\\\"),
            '\r' => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                    escaped.push_str("\\n");
                } else {
                    escaped.push('\r');
                }
            }
            '\n' => escaped.push_str("\\n"),
            _ => escaped.push(c),
        }
    }
    // The leading marker is escaped last, otherwise the backslash added here
    // would be doubled by the first replacement.
    if let Some(position) = escaped.find(|c: char| !is_js_whitespace(c)) {
        let marker = escaped[position..].chars().next().unwrap();
        if marker == '>' || marker == '}' {
            escaped.insert(position, '\\');
        }
    }
    escaped
}

/// Restores the escape sequences of a topic.
///
/// Port of `unescapeTopic`: `\n` becomes a line break, `\|>` becomes `|>` and
/// `\}` becomes `}`.
pub fn unescape_topic(topic: &str) -> String {
    let mut plain = String::with_capacity(topic.len());
    let bytes = topic.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'\\' {
            let rest = &topic[index..];
            if rest.starts_with("\\n") {
                plain.push('\n');
                index += 2;
                continue;
            }
            if rest.starts_with("\\|>") {
                plain.push_str("|>");
                index += 3;
                continue;
            }
            if rest.starts_with("\\}") {
                plain.push('}');
                index += 2;
                continue;
            }
            plain.push('\\');
            index += 1;
            continue;
        }
        let c = topic[index..].chars().next().unwrap();
        plain.push(c);
        index += c.len_utf8();
    }
    plain
}

/// A node of the plaintext tree while it is being built.
struct ArenaNode {
    /// The node itself, without children.
    node: NodeObj,
    /// Ids of the children in the arena, `None` while the node has no
    /// children array at all.
    children: Option<Vec<usize>>,
}

/// The arena that holds the nodes while the plaintext is parsed.
struct Arena {
    nodes: Vec<ArenaNode>,
}

impl Arena {
    /// Appends a node and returns its index.
    fn push(&mut self, node: NodeObj) -> usize {
        self.nodes.push(ArenaNode {
            node,
            children: None,
        });
        self.nodes.len() - 1
    }

    /// Materializes a node and its subtree.
    fn build(&self, index: usize) -> NodeObj {
        let mut node = self.nodes[index].node.clone();
        if let Some(children) = &self.nodes[index].children {
            node.children = Some(children.iter().map(|&child| self.build(child)).collect());
        }
        node
    }
}

/// Converts the plaintext format into [`MindElixirData`].
///
/// Port of `plaintextToMindElixir`. When the plaintext contains more than one
/// top level node, a synthetic root with the given name is created to wrap
/// them as first level children.
pub fn plaintext_to_mind_elixir(
    plaintext: &str,
    root_name: &str,
) -> Result<MindElixirData, PlaintextError> {
    plaintext_to_mind_elixir_with(plaintext, root_name, &mut generate_uid)
}

/// Converts the plaintext format into [`MindElixirData`] with a custom id
/// generator.
///
/// The generator makes the conversion reproducible, which the tests rely on.
pub fn plaintext_to_mind_elixir_with(
    plaintext: &str,
    root_name: &str,
    id_gen: &mut dyn FnMut() -> Uid,
) -> Result<MindElixirData, PlaintextError> {
    // Blank lines are removed completely, they do not influence the
    // indentation of the following line.
    let lines: Vec<&str> = plaintext
        .split('\n')
        .filter(|line| !js_trim(line).is_empty())
        .collect();

    if lines.is_empty() {
        return Err(PlaintextError::NoRootNode);
    }

    let mut arena = Arena { nodes: Vec::new() };
    let mut top_level: Vec<usize> = Vec::new();
    // The stack holds the current ancestry path: the indentation and the
    // arena index of every node on the path.
    let mut stack: Vec<(usize, usize)> = Vec::new();
    let mut arrow_lines: Vec<(Arrow, Option<String>, usize)> = Vec::new();
    let mut summaries: Vec<Summary> = Vec::new();
    let mut node_id_map: HashMap<String, Uid> = HashMap::new();

    for line in lines {
        let indent = get_indent(line);
        let parsed = parse_line(line, id_gen);

        // Pop the stack until we find the parent for this indentation.
        while let Some((stack_indent, _)) = stack.last() {
            if *stack_indent >= indent {
                stack.pop();
            } else {
                break;
            }
        }

        let parent_index = stack.last().map(|(_, index)| *index);
        let parent_id = parent_index.map(|index| arena.nodes[index].node.id.clone());

        match parsed {
            ParsedLine::Arrow(arrow) => {
                let index = match parent_index {
                    Some(index) => arena.nodes[index]
                        .children
                        .get_or_insert_with(Vec::new)
                        .len(),
                    None => top_level.len(),
                };
                arrow_lines.push((arrow, parent_id, index));
            }
            ParsedLine::Summary(content) => {
                let siblings = match parent_index {
                    Some(index) => arena.nodes[index]
                        .children
                        .get_or_insert_with(Vec::new)
                        .len(),
                    None => top_level.len(),
                };
                let parent_id = parent_id.unwrap_or_default();
                if let Some(summary) = parse_summary(&content, siblings, &parent_id, id_gen) {
                    summaries.push(summary);
                }
            }
            ParsedLine::Node {
                topic,
                ref_id,
                style,
            } => {
                let id = id_gen();
                let mut node = NodeObj {
                    topic,
                    id: id.clone(),
                    style,
                    ..Default::default()
                };
                if let Some(ref_id) = ref_id {
                    node.metadata = Some(serde_json::json!({ "refId": ref_id }));
                    node_id_map.insert(ref_id, id);
                }
                let index = arena.push(node);
                match parent_index {
                    Some(parent) => arena.nodes[parent]
                        .children
                        .get_or_insert_with(Vec::new)
                        .push(index),
                    None => top_level.push(index),
                }
                stack.push((indent, index));
            }
        }
    }

    if top_level.is_empty() {
        return Err(PlaintextError::NoRootNode);
    }

    // A single top level node becomes the root, several of them are wrapped
    // in a synthetic root.
    let node_data = if top_level.len() == 1 {
        arena.build(top_level[0])
    } else {
        let mut root = NodeObj {
            topic: root_name.to_string(),
            id: id_gen(),
            ..Default::default()
        };
        root.children = Some(top_level.iter().map(|&index| arena.build(index)).collect());
        root
    };

    // The arrows reference the nodes by their reference id; the ids are only
    // known once the whole plaintext was parsed.
    let arrows: Vec<Arrow> = arrow_lines
        .into_iter()
        .map(|(mut arrow, parent_id, index)| {
            if let Some(resolved) = node_id_map.get(&arrow.from) {
                arrow.from = resolved.clone();
            }
            if let Some(resolved) = node_id_map.get(&arrow.to) {
                arrow.to = resolved.clone();
            }
            arrow.metadata = Some(serde_json::json!({ "parentId": parent_id, "index": index }));
            arrow
        })
        .collect();

    Ok(MindElixirData {
        node_data,
        arrows: if arrows.is_empty() {
            None
        } else {
            Some(arrows)
        },
        summaries: if summaries.is_empty() {
            None
        } else {
            Some(summaries)
        },
        ..Default::default()
    })
}

/// A node of the plaintext tree while it is written back.
struct PlaintextTree<'a> {
    /// The node itself.
    node: &'a NodeObj,
    /// The children of the node.
    children: Vec<usize>,
    /// `slots[i]` holds the elements that are written *before* `children[i]`,
    /// `slots[children.len()]` the elements written after all children.
    slots: Vec<Vec<PlaintextElement>>,
}

/// An arrow or a summary that is written into a slot of the tree.
#[derive(Debug, Clone, Copy)]
enum PlaintextElement {
    /// Index into the list of arrows.
    Arrow(usize),
    /// Index into the list of summaries.
    Summary(usize),
}

/// Builds the plaintext tree of a node and registers it in the id map.
fn build_plaintext_tree<'a>(
    node: &'a NodeObj,
    arena: &mut Vec<PlaintextTree<'a>>,
    tree_map: &mut HashMap<String, usize>,
) -> usize {
    let index = arena.len();
    let child_len = node.children.as_ref().map(|c| c.len()).unwrap_or(0);
    arena.push(PlaintextTree {
        node,
        children: Vec::new(),
        slots: vec![Vec::new(); child_len + 1],
    });
    tree_map.insert(node.id.clone(), index);
    if let Some(children) = &node.children {
        let mut child_indices = Vec::with_capacity(children.len());
        for child in children {
            child_indices.push(build_plaintext_tree(child, arena, tree_map));
        }
        arena[index].children = child_indices;
    }
    index
}

/// Returns the reference id of a node, falling back to its own id.
fn get_ref_id(id: &str, tree_map: &HashMap<String, usize>, arena: &[PlaintextTree]) -> String {
    tree_map
        .get(id)
        .and_then(|&index| arena[index].node.metadata.as_ref())
        .and_then(|metadata| metadata.get("refId"))
        .and_then(|value| value.as_str())
        .unwrap_or(id)
        .to_string()
}

/// Writes the format of an arrow line.
fn format_arrow_line(indent: &str, arrow: &Arrow, from: &str, to: &str) -> String {
    let connector = if arrow.bidirectional.unwrap_or(false) {
        format!("<-{}->", arrow.label)
    } else {
        format!(">-{}->", arrow.label)
    };
    let delta1 = arrow
        .delta1
        .map(|delta| format!(" ({},{})", delta.x, delta.y))
        .unwrap_or_default();
    let delta2 = arrow
        .delta2
        .map(|delta| format!(" ({},{})", delta.x, delta.y))
        .unwrap_or_default();
    format!("{indent}- > [^{from}]{delta1} {connector}{delta2} [^{to}]")
}

/// Writes the tree into the plaintext format.
///
/// Port of `mindElixirToPlaintext`.
pub fn mind_elixir_to_plaintext(data: &MindElixirData) -> String {
    let arrows: &[Arrow] = data.arrows.as_deref().unwrap_or(&[]);
    let summaries: &[Summary] = data.summaries.as_deref().unwrap_or(&[]);

    let mut arena: Vec<PlaintextTree> = Vec::new();
    let mut tree_map: HashMap<String, usize> = HashMap::new();
    build_plaintext_tree(&data.node_data, &mut arena, &mut tree_map);

    let mut referenced_ids: HashSet<String> = HashSet::new();
    let mut root_arrows: Vec<usize> = Vec::new();

    // Insert the arrows into the tree.
    for (index, arrow) in arrows.iter().enumerate() {
        referenced_ids.insert(arrow.from.clone());
        referenced_ids.insert(arrow.to.clone());

        let parent_id = arrow
            .metadata
            .as_ref()
            .and_then(|metadata| metadata.get("parentId"))
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty());
        let slot_index = arrow
            .metadata
            .as_ref()
            .and_then(|metadata| metadata.get("index"))
            .and_then(|value| value.as_i64())
            .map(|value| value.max(0) as usize)
            .unwrap_or(usize::MAX);

        match parent_id.and_then(|parent| tree_map.get(parent)) {
            None => root_arrows.push(index),
            Some(&tree_index) => {
                let slot = slot_index.min(arena[tree_index].children.len());
                arena[tree_index].slots[slot].push(PlaintextElement::Arrow(index));
            }
        }
    }

    // Insert the summaries into the tree. A summary of `[start, end]` is
    // written after the child at `end`.
    for (index, summary) in summaries.iter().enumerate() {
        if let Some(&tree_index) = tree_map.get(&summary.parent) {
            let slot = summary
                .end
                .saturating_add(1)
                .min(arena[tree_index].children.len());
            arena[tree_index].slots[slot].push(PlaintextElement::Summary(index));
        }
    }

    let mut lines: Vec<String> = Vec::new();
    dump_plaintext_tree(
        0,
        0,
        &arena,
        &tree_map,
        &referenced_ids,
        arrows,
        summaries,
        &mut lines,
    );

    // The root level arrows are written at the very end of the document.
    for &index in &root_arrows {
        let arrow = &arrows[index];
        let from = get_ref_id(&arrow.from, &tree_map, &arena);
        let to = get_ref_id(&arrow.to, &tree_map, &arena);
        lines.push(format_arrow_line("", arrow, &from, &to));
    }

    let mut output = lines.join("\n");
    output.push('\n');
    output
}

/// Writes a node of the plaintext tree and its subtree.
#[allow(clippy::too_many_arguments)]
fn dump_plaintext_tree(
    tree_index: usize,
    depth: usize,
    arena: &[PlaintextTree],
    tree_map: &HashMap<String, usize>,
    referenced_ids: &HashSet<String>,
    arrows: &[Arrow],
    summaries: &[Summary],
    lines: &mut Vec<String>,
) {
    let indent = "  ".repeat(depth);
    let child_indent = "  ".repeat(depth + 1);
    let node = arena[tree_index].node;

    let mut parts = vec![escape_topic(&node.topic)];

    let meta_ref_id = node
        .metadata
        .as_ref()
        .and_then(|metadata| metadata.get("refId"))
        .and_then(|value| value.as_str());
    let ref_id = match meta_ref_id {
        Some(id) => Some(id.to_string()),
        None => {
            if referenced_ids.contains(&node.id) {
                Some(node.id.clone())
            } else {
                None
            }
        }
    };
    if let Some(id) = ref_id {
        if !id.is_empty() {
            parts.push(format!("[^{id}]"));
        }
    }

    if let Some(style) = &node.style {
        if !style.is_empty() {
            parts.push(serde_json::to_string(style).unwrap_or_default());
        }
    }

    lines.push(format!("{indent}- {}", parts.join(" ")));

    let child_len = arena[tree_index].children.len();
    for slot_index in 0..=child_len {
        for element in arena[tree_index].slots[slot_index].clone() {
            match element {
                PlaintextElement::Arrow(index) => {
                    let arrow = &arrows[index];
                    let from = get_ref_id(&arrow.from, tree_map, arena);
                    let to = get_ref_id(&arrow.to, tree_map, arena);
                    lines.push(format_arrow_line(&child_indent, arrow, &from, &to));
                }
                PlaintextElement::Summary(index) => {
                    let summary = &summaries[index];
                    let count = summary.end as i64 - summary.start as i64 + 1;
                    let count_annotation = if count == child_len as i64 {
                        String::new()
                    } else {
                        format!(":{count} ")
                    };
                    lines.push(format!(
                        "{child_indent}- }}{count_annotation}{}",
                        summary.label
                    ));
                }
            }
        }

        if slot_index < child_len {
            let child = arena[tree_index].children[slot_index];
            dump_plaintext_tree(
                child,
                depth + 1,
                arena,
                tree_map,
                referenced_ids,
                arrows,
                summaries,
                lines,
            );
        }
    }
}

/// Base 36 representation of a number, like `Number.prototype.toString(36)`.
fn base36(mut value: u64) -> String {
    const DIGITS: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    if value == 0 {
        return "0".to_string();
    }
    let mut buffer = Vec::new();
    while value > 0 {
        buffer.push(DIGITS[(value % 36) as usize]);
        value /= 36;
    }
    buffer.reverse();
    String::from_utf8(buffer).expect("base36 digits are ascii")
}

/// Generates an id in the format of mind-elixir's `generateUUID()`:
/// the current timestamp in base 36 followed by six random base 36 characters.
fn generate_uid() -> Uid {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    use std::time::{SystemTime, UNIX_EPOCH};

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let millis = now.as_millis() as u64;
    let nanos = now.subsec_nanos() as u64;

    let state = RandomState::new();
    let mut suffix = String::with_capacity(6);
    for index in 0..6u64 {
        let mut hasher = state.build_hasher();
        hasher.write_u64(nanos);
        hasher.write_u64(index);
        suffix.push(char::from(
            b"0123456789abcdefghijklmnopqrstuvwxyz"[(hasher.finish() % 36) as usize],
        ));
    }
    format!("{}{}", base36(millis), suffix)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Deterministic id generator for the tests.
    fn counter() -> impl FnMut() -> Uid {
        let mut counter = 0u32;
        move || {
            counter += 1;
            format!("id-{counter}")
        }
    }

    fn parse(text: &str) -> MindElixirData {
        plaintext_to_mind_elixir_with(text, "Root", &mut counter()).unwrap()
    }

    fn topics(node: &NodeObj) -> Vec<&str> {
        let mut out = vec![node.topic.as_str()];
        if let Some(children) = &node.children {
            for child in children {
                out.extend(topics(child));
            }
        }
        out
    }

    #[test]
    fn parses_a_nested_tree() {
        let data = parse("- Root\n  - Child 1\n    - Child 1-1\n  - Child 2\n");
        assert_eq!(data.node_data.topic, "Root");
        assert_eq!(data.node_data.id, "id-1");
        let children = data.node_data.children.as_ref().unwrap();
        assert_eq!(children.len(), 2);
        assert_eq!(children[0].topic, "Child 1");
        assert_eq!(children[0].children.as_ref().unwrap()[0].topic, "Child 1-1");
        assert_eq!(children[1].topic, "Child 2");
        // a leaf has no children array at all
        assert!(children[1].children.is_none());
    }

    #[test]
    fn wraps_several_top_level_nodes_into_a_synthetic_root() {
        let data = parse("- A\n- B\n");
        assert_eq!(data.node_data.topic, "Root");
        assert_eq!(data.node_data.id, "id-3");
        let children = data.node_data.children.as_ref().unwrap();
        assert_eq!(children.len(), 2);
        assert_eq!(children[0].topic, "A");
        assert_eq!(children[1].topic, "B");
    }

    #[test]
    fn uses_the_given_root_name_for_the_synthetic_root() {
        let data = plaintext_to_mind_elixir_with("- A\n- B\n", "Mind Map", &mut counter()).unwrap();
        assert_eq!(data.node_data.topic, "Mind Map");
    }

    #[test]
    fn empty_input_is_rejected() {
        assert_eq!(
            plaintext_to_mind_elixir_with("", "Root", &mut counter()).unwrap_err(),
            PlaintextError::NoRootNode
        );
        assert_eq!(
            plaintext_to_mind_elixir_with("   \n\t\n", "Root", &mut counter()).unwrap_err(),
            PlaintextError::NoRootNode
        );
    }

    #[test]
    fn input_without_any_node_is_rejected() {
        assert_eq!(
            plaintext_to_mind_elixir_with("- > [^a] <-l-> [^b]\n", "Root", &mut counter())
                .unwrap_err(),
            PlaintextError::NoRootNode
        );
    }

    #[test]
    fn blank_lines_are_ignored() {
        let data = parse("- Root\n\n  - Child\n\n\n  - Child 2\n");
        assert_eq!(data.node_data.children.as_ref().unwrap().len(), 2);
    }

    #[test]
    fn the_indentation_is_counted_in_characters() {
        // a tab counts as one level, two spaces count as two levels
        let data = parse("- Root\n\t- Tab Child\n");
        assert_eq!(data.node_data.children.as_ref().unwrap().len(), 1);
        assert_eq!(
            data.node_data.children.as_ref().unwrap()[0].topic,
            "Tab Child"
        );
    }

    #[test]
    fn the_dash_marker_is_optional() {
        let data = parse("Root\n  Child\n");
        assert_eq!(data.node_data.topic, "Root");
        assert_eq!(data.node_data.children.as_ref().unwrap()[0].topic, "Child");
    }

    #[test]
    fn parses_a_style_block() {
        let data = parse("- Node {\"color\": \"#e87a90\", \"fontSize\": \"18px\"}\n");
        let style = data.node_data.style.as_ref().unwrap();
        assert_eq!(style.color.as_deref(), Some("#e87a90"));
        assert_eq!(style.font_size.as_deref(), Some("18px"));
        assert_eq!(data.node_data.topic, "Node");
    }

    #[test]
    fn an_invalid_style_block_is_ignored_and_stays_in_the_topic() {
        let data = parse("- Node {color: #e87a90}\n");
        assert!(data.node_data.style.is_none());
        assert_eq!(data.node_data.topic, "Node {color: #e87a90}");
    }

    #[test]
    fn an_empty_style_block_is_not_a_style() {
        let data = parse("- Node {}\n");
        assert!(data.node_data.style.is_none());
        assert_eq!(data.node_data.topic, "Node {}");
    }

    #[test]
    fn parses_a_reference_id() {
        let data = parse("- Node [^node-1]\n");
        assert_eq!(data.node_data.topic, "Node");
        assert_eq!(
            data.node_data.metadata.as_ref().unwrap()["refId"],
            serde_json::json!("node-1")
        );
    }

    #[test]
    fn parses_a_style_and_a_reference_id_together() {
        let data = parse("- Node [^node-1] {\"color\": \"red\"}\n");
        assert_eq!(data.node_data.topic, "Node");
        assert_eq!(
            data.node_data.metadata.as_ref().unwrap()["refId"],
            serde_json::json!("node-1")
        );
        assert_eq!(
            data.node_data.style.as_ref().unwrap().color.as_deref(),
            Some("red")
        );
    }

    #[test]
    fn unescapes_the_escape_sequences_of_a_topic() {
        let data = parse("- a\\nb\n");
        assert_eq!(data.node_data.topic, "a\nb");

        let data = parse("- a\\}b\n");
        assert_eq!(data.node_data.topic, "a}b");

        let data = parse("- a\\|>b\n");
        assert_eq!(data.node_data.topic, "a|>b");
    }

    #[test]
    fn a_topic_that_starts_with_gt_but_is_no_arrow_stays_a_node() {
        let data = parse("- > quoted reply\n");
        assert_eq!(data.node_data.topic, "> quoted reply");
    }

    #[test]
    fn a_topic_that_starts_with_a_brace_becomes_a_summary() {
        // `}` always starts a summary line, there is no way to write a topic
        // that starts with a brace. The summary is dropped because the parent
        // has no children yet, but the empty children array is allocated.
        let data = parse("- Root\n  - } oops\n");
        assert_eq!(data.node_data.topic, "Root");
        assert!(data.summaries.is_none());
        assert_eq!(data.node_data.children, Some(vec![]));
    }

    #[test]
    fn parses_a_bidirectional_arrow() {
        let data = parse("- A [^a]\n- B [^b]\n- > [^a] <-Link-> [^b]\n");
        let arrows = data.arrows.as_ref().unwrap();
        assert_eq!(arrows.len(), 1);
        assert_eq!(arrows[0].label, "Link");
        assert_eq!(arrows[0].from, "id-1");
        assert_eq!(arrows[0].to, "id-2");
        assert_eq!(arrows[0].bidirectional, Some(true));
        assert!(arrows[0].delta1.is_none());
    }

    #[test]
    fn parses_a_unidirectional_arrow_with_control_points() {
        let data = parse("- A [^a]\n- B [^b]\n- > [^a] (1,2) >-Link-> (3,4) [^b]\n");
        let arrows = data.arrows.as_ref().unwrap();
        assert_eq!(arrows.len(), 1);
        assert_eq!(arrows[0].bidirectional, None);
        assert_eq!(arrows[0].delta1.unwrap().x, 1.0);
        assert_eq!(arrows[0].delta1.unwrap().y, 2.0);
        assert_eq!(arrows[0].delta2.unwrap().x, 3.0);
        assert_eq!(arrows[0].delta2.unwrap().y, 4.0);
    }

    #[test]
    fn an_unresolvable_reference_stays_the_raw_reference() {
        let data = parse("- A\n- > [^missing] <-Link-> [^gone]\n");
        let arrows = data.arrows.as_ref().unwrap();
        assert_eq!(arrows[0].from, "missing");
        assert_eq!(arrows[0].to, "gone");
    }

    #[test]
    fn the_arrow_metadata_carries_the_parent_and_the_index() {
        let data = parse("- A [^a]\n  - B [^b]\n  - > [^a] <-Link-> [^b]\n");
        let arrows = data.arrows.as_ref().unwrap();
        let metadata = arrows[0].metadata.as_ref().unwrap();
        assert_eq!(metadata["parentId"], serde_json::json!("id-1"));
        assert_eq!(metadata["index"], serde_json::json!(1));
    }

    #[test]
    fn parses_a_summary_with_an_explicit_count() {
        let data = parse("- Root\n  - A\n  - B\n  - }:2 Summary\n");
        let summaries = data.summaries.as_ref().unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].label, "Summary");
        assert_eq!(summaries[0].parent, "id-1");
        assert_eq!(summaries[0].start, 0);
        assert_eq!(summaries[0].end, 1);
    }

    #[test]
    fn parses_a_summary_without_a_count() {
        let data = parse("- Root\n  - A\n  - B\n  - } Summary\n");
        let summaries = data.summaries.as_ref().unwrap();
        assert_eq!(summaries[0].label, "Summary");
        assert_eq!(summaries[0].start, 0);
        assert_eq!(summaries[0].end, 1);
    }

    #[test]
    fn a_summary_without_siblings_is_dropped() {
        let data = parse("- Root\n  - } Summary\n");
        assert!(data.summaries.is_none());
    }

    #[test]
    fn writes_the_plaintext_back_with_two_space_indentation() {
        let data = parse("- Root\n  - Child 1\n    - Child 1-1\n  - Child 2\n");
        let text = mind_elixir_to_plaintext(&data);
        assert_eq!(text, "- Root\n  - Child 1\n    - Child 1-1\n  - Child 2\n");
    }

    #[test]
    fn writes_the_style_and_the_reference_id_back() {
        let data = parse("- Node [^node-1] {\"color\": \"red\"}\n");
        let text = mind_elixir_to_plaintext(&data);
        assert!(text.starts_with("- Node [^node-1] {"));
        assert!(text.contains("\"color\":\"red\""));
    }

    #[test]
    fn writes_an_arrow_line_with_the_reference_ids() {
        // Two top level nodes are wrapped in a synthetic root. The arrow line
        // has the same indent as its siblings, so the stack is popped and the
        // arrow has no parent — it is written last, without indentation.
        let data = parse("- A [^a]\n- B [^b]\n- > [^a] <-Link-> [^b]\n");
        let text = mind_elixir_to_plaintext(&data);
        assert_eq!(
            text,
            "- Root\n  - A [^a]\n  - B [^b]\n- > [^a] <-Link-> [^b]\n"
        );
    }

    #[test]
    fn writes_a_summary_line_with_the_count_annotation() {
        // the summary covers two of three children, so the count is written
        let data = parse("- Root\n  - A\n  - B\n  - C\n  - }:2 Summary\n");
        let text = mind_elixir_to_plaintext(&data);
        assert_eq!(text, "- Root\n  - A\n  - B\n  - C\n  - }:2 Summary\n");
    }

    #[test]
    fn omits_the_count_annotation_when_all_children_are_summarized() {
        let data = parse("- Root\n  - A\n  - B\n  - }:2 Summary\n");
        let text = mind_elixir_to_plaintext(&data);
        assert_eq!(text, "- Root\n  - A\n  - B\n  - }Summary\n");
    }

    #[test]
    fn escapes_a_topic_with_a_line_break() {
        let mut data = parse("- Root\n  - Child\n");
        data.node_data.children.as_mut().unwrap()[0].topic = "a\nb".to_string();
        let text = mind_elixir_to_plaintext(&data);
        assert_eq!(text, "- Root\n  - a\\nb\n");
    }

    #[test]
    fn escapes_a_leading_marker_of_a_topic() {
        assert_eq!(escape_topic("> quote"), "\\> quote");
        assert_eq!(escape_topic("} brace"), "\\} brace");
        assert_eq!(escape_topic("  > quote"), "  \\> quote");
        assert_eq!(escape_topic("a\\b"), "a\\\\b");
        assert_eq!(escape_topic("plain"), "plain");
    }

    #[test]
    fn round_trips_a_plaintext_document() {
        let text = "- Root\n  - Child 1\n    - Child 1-1\n  - Child 2\n";
        let data = parse(text);
        assert_eq!(mind_elixir_to_plaintext(&data), text);
    }

    #[test]
    fn round_trips_a_document_with_arrows_and_summaries() {
        let text =
            "- Root\n  - A [^a]\n  - B [^b]\n  - C\n  - }:2 Group\n  - > [^a] <-Link-> [^b]\n";
        let data = parse(text);
        let written = mind_elixir_to_plaintext(&data);
        // the summary is written after the children it covers, the arrow keeps
        // its slot
        assert!(written.contains("- }:2 Group"), "{written}");
        assert!(written.contains("- > [^a] <-Link-> [^b]"), "{written}");
    }

    #[test]
    fn parses_the_example_of_the_javascript_implementation() {
        let text = "- Root Node\n  - Child Node 1\n    - Child Node 1-1 {\"color\": \"#e87a90\", \"fontSize\": \"18px\"}\n    - Child Node 1-2\n    - Child Node 1-3\n    - }:2 Summary of first two nodes\n  - Child Node 2\n    - Child Node 2-1 [^node-2-1]\n    - Child Node 2-2 [^id2]\n    - Child Node 2-3\n    - > [^node-2-1] <-Bidirectional Link-> [^id2]\n";
        let data = parse(text);
        assert_eq!(data.node_data.topic, "Root Node");
        assert_eq!(topics(&data.node_data).len(), 9);
        let summaries = data.summaries.as_ref().unwrap();
        assert_eq!(summaries[0].label, "Summary of first two nodes");
        // the summary covers the last two of the three children
        assert_eq!(summaries[0].start, 1);
        assert_eq!(summaries[0].end, 2);
        let arrows = data.arrows.as_ref().unwrap();
        assert_eq!(arrows[0].label, "Bidirectional Link");
    }
}

//! Serde data model of the mind-elixir map format.
//!
//! Every struct mirrors its JavaScript counterpart in
//! `vendor/mind-elixir/src/types/index.ts`, `vendor/mind-elixir/src/arrow.ts`
//! and `vendor/mind-elixir/src/summary.ts`:
//!
//! * the JSON names are kept byte-identical to the JavaScript ones, so the
//!   serialized output can be handed to mind-elixir unchanged;
//! * every optional field is annotated with
//!   `skip_serializing_if = "Option::is_none"`, which reproduces the
//!   JavaScript behaviour of *omitting* absent properties (JavaScript
//!   `undefined` disappears from `JSON.stringify` output);
//! * `parent` is deliberately **not** modelled: mind-elixir adds it
//!   programmatically (`fillParent`) and never exports it
//!   (`NodeObjExport = Omit<NodeObj, 'parent'>`). A cyclic parent pointer
//!   could not be serialized anyway.

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::collections::BTreeMap;

/// Unique identifier of a node, an arrow or a summary inside a map.
pub type Uid = String;

/// A node of a mind map (`NodeObj` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NodeObj {
    /// Text of the node.
    ///
    /// The JavaScript type declares `topic: string` (required), but the value
    /// may be an empty string. A missing `topic` is therefore accepted and
    /// decoded as an empty string.
    #[serde(default)]
    pub topic: String,
    /// Unique id of the node.
    pub id: Uid,
    /// Inline style of the node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<NodeStyle>,
    /// Child nodes, `None` when the node has never been expanded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<NodeObj>>,
    /// Tags attached to the node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<Tag>>,
    /// Icon names attached to the node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icons: Option<Vec<String>>,
    /// Hyperlink attached to the node.
    #[serde(rename = "hyperLink", default, skip_serializing_if = "Option::is_none")]
    pub hyper_link: Option<String>,
    /// Whether the node is expanded (`undefined` means "not set").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expanded: Option<bool>,
    /// Side of the root the branch of this node lives on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<Direction>,
    /// Image rendered inside the node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<NodeImage>,
    /// Color of the branch this node belongs to.
    #[serde(
        rename = "branchColor",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub branch_color: Option<String>,
    /// Raw HTML rendered inside the node (replaces the whole node content).
    #[serde(
        rename = "dangerouslySetInnerHTML",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub dangerously_set_inner_html: Option<String>,
    /// Free-form note.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// Free-form metadata (`metadata` in mind-elixir).
    ///
    /// The plaintext format stores `{"refId": "..."}` here, the arrow format
    /// stores `{"parentId": ..., "index": ...}`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metadata: Option<serde_json::Value>,
}

/// Inline style of a node (`NodeObj['style']` in mind-elixir).
///
/// The JavaScript type is `Partial<{fontSize, fontFamily, color, background,
/// fontWeight, width, border, textDecoration}>`. The known keys are modelled
/// explicitly, every other key is kept in [`NodeStyle::extra`] so that a style
/// block that the plaintext parser accepted is not silently dropped.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NodeStyle {
    /// `fontSize` style property.
    #[serde(rename = "fontSize", default, skip_serializing_if = "Option::is_none")]
    pub font_size: Option<String>,
    /// `fontFamily` style property.
    #[serde(
        rename = "fontFamily",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub font_family: Option<String>,
    /// `color` style property.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// `background` style property.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    /// `fontWeight` style property.
    #[serde(
        rename = "fontWeight",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub font_weight: Option<String>,
    /// `width` style property.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<String>,
    /// `border` style property.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub border: Option<String>,
    /// `textDecoration` style property.
    #[serde(
        rename = "textDecoration",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub text_decoration: Option<String>,
    /// Style keys that mind-elixir does not declare.
    #[serde(flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
}

impl NodeStyle {
    /// Returns `true` when the style carries no property at all.
    ///
    /// Mirrors `Object.keys(style).length > 0` in the JavaScript
    /// implementation, which decides whether a style is written back to the
    /// plaintext format.
    pub fn is_empty(&self) -> bool {
        self.font_size.is_none()
            && self.font_family.is_none()
            && self.color.is_none()
            && self.background.is_none()
            && self.font_weight.is_none()
            && self.width.is_none()
            && self.border.is_none()
            && self.text_decoration.is_none()
            && self.extra.is_empty()
    }

    /// Number of style properties that are set.
    pub fn len(&self) -> usize {
        [
            self.font_size.is_some(),
            self.font_family.is_some(),
            self.color.is_some(),
            self.background.is_some(),
            self.font_weight.is_some(),
            self.width.is_some(),
            self.border.is_some(),
            self.text_decoration.is_some(),
        ]
        .iter()
        .filter(|set| **set)
        .count()
            + self.extra.len()
    }
}

/// A tag of a node: either plain text or a full tag object.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Tag {
    /// A plain text tag.
    Text(String),
    /// A tag object with optional styling.
    Object(TagObj),
}

/// Tag object of a node (`TagObj` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TagObj {
    /// Text of the tag.
    #[serde(default)]
    pub text: String,
    /// Optional inline style of the tag.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<serde_json::Value>,
    /// Optional CSS class name of the tag.
    #[serde(rename = "className", default, skip_serializing_if = "Option::is_none")]
    pub class_name: Option<String>,
}

/// Image rendered inside a node.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NodeImage {
    /// Image URL.
    #[serde(default)]
    pub url: String,
    /// Width in pixels.
    #[serde(default)]
    pub width: u32,
    /// Height in pixels.
    #[serde(default)]
    pub height: u32,
    /// How the image fills its box.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fit: Option<ImageFit>,
}

/// Object-fit mode of a node image.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageFit {
    /// `fill`.
    Fill,
    /// `contain`.
    Contain,
    /// `cover`.
    Cover,
}

/// Side of the root a branch lives on (`Left | Right` in mind-elixir).
///
/// Serialized as the number `0` (left) or `1` (right), exactly like the
/// JavaScript `Left = 0` / `Right = 1` constants.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    /// Left hand side of the root.
    Left,
    /// Right hand side of the root.
    Right,
}

impl Serialize for Direction {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u8(match self {
            Direction::Left => 0,
            Direction::Right => 1,
        })
    }
}

impl<'de> Deserialize<'de> for Direction {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match u8::deserialize(deserializer)? {
            0 => Ok(Direction::Left),
            1 => Ok(Direction::Right),
            other => Err(D::Error::custom(format!(
                "invalid direction value: {other}, expected 0 (left) or 1 (right)"
            ))),
        }
    }
}

/// Control point offset of an arrow (`{x, y}` in mind-elixir).
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Delta {
    /// Horizontal offset.
    #[serde(default)]
    pub x: f64,
    /// Vertical offset.
    #[serde(default)]
    pub y: f64,
}

/// Style of an arrow (`ArrowStyle` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ArrowStyle {
    /// Stroke color.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke: Option<String>,
    /// Stroke width, a string or a number.
    #[serde(
        rename = "strokeWidth",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub stroke_width: Option<serde_json::Value>,
    /// Stroke dash array.
    #[serde(
        rename = "strokeDasharray",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub stroke_dasharray: Option<String>,
    /// Opacity, a string or a number.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<serde_json::Value>,
    /// Color of the arrow label.
    #[serde(
        rename = "labelColor",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub label_color: Option<String>,
}

/// An arrow between two nodes (`Arrow` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Arrow {
    /// Unique id of the arrow.
    #[serde(default)]
    pub id: Uid,
    /// Label of the arrow.
    #[serde(default)]
    pub label: String,
    /// Id of the node the arrow starts at.
    pub from: Uid,
    /// Id of the node the arrow ends at.
    pub to: Uid,
    /// Offset of the control point at the start.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta1: Option<Delta>,
    /// Offset of the control point at the end.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta2: Option<Delta>,
    /// Whether the arrow points in both directions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bidirectional: Option<bool>,
    /// Style of the arrow.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<ArrowStyle>,
    /// Free-form metadata.
    ///
    /// The plaintext format stores `{"parentId": ..., "index": ...}` here.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metadata: Option<serde_json::Value>,
}

/// Style of a summary (`SummaryStyle` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SummaryStyle {
    /// Stroke color of the bracket.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke: Option<String>,
    /// Color of the summary label.
    #[serde(
        rename = "labelColor",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub label_color: Option<String>,
}

/// A summary that groups a range of sibling nodes (`Summary` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Summary {
    /// Unique id of the summary.
    #[serde(default)]
    pub id: Uid,
    /// Label of the summary.
    #[serde(default)]
    pub label: String,
    /// Id of the node the summarized nodes are children of.
    #[serde(default)]
    pub parent: Uid,
    /// Index of the first summarized child.
    #[serde(default)]
    pub start: usize,
    /// Index of the last summarized child.
    #[serde(default)]
    pub end: usize,
    /// Style of the summary.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<SummaryStyle>,
}

/// The exported data of a mind map (`MindElixirData` in mind-elixir).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MindElixirData {
    /// Root node of the map.
    #[serde(rename = "nodeData")]
    pub node_data: NodeObj,
    /// Arrows of the map.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub arrows: Option<Vec<Arrow>>,
    /// Summaries of the map.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summaries: Option<Vec<Summary>>,
    /// Layout direction of the map (`0`..`3`).
    ///
    /// This is the *layout* direction and must not be confused with
    /// [`NodeObj::direction`], which is the side of the root a branch lives on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<u8>,
    /// Theme of the map, kept opaque.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub theme: Option<serde_json::Value>,
    /// Whether the map is rendered in compact mode.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compact: Option<bool>,
    /// Free-form map metadata.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meta: Option<serde_json::Value>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn node_obj_serializes_with_mind_elixir_field_names() {
        let node = NodeObj {
            topic: "Root".into(),
            id: "root-id".into(),
            hyper_link: Some("https://example.com".into()),
            branch_color: Some("#fff".into()),
            dangerously_set_inner_html: Some("<b>x</b>".into()),
            expanded: Some(true),
            direction: Some(Direction::Right),
            children: Some(vec![NodeObj {
                topic: "Child".into(),
                id: "child-id".into(),
                ..Default::default()
            }]),
            ..Default::default()
        };
        let json = serde_json::to_string(&node).unwrap();
        assert_eq!(
            json,
            r##"{"topic":"Root","id":"root-id","children":[{"topic":"Child","id":"child-id"}],"hyperLink":"https://example.com","expanded":true,"direction":1,"branchColor":"#fff","dangerouslySetInnerHTML":"<b>x</b>"}"##
        );
    }

    #[test]
    fn absent_optional_fields_are_omitted() {
        let node = NodeObj {
            topic: "x".into(),
            id: "1".into(),
            ..Default::default()
        };
        assert_eq!(
            serde_json::to_string(&node).unwrap(),
            r#"{"topic":"x","id":"1"}"#
        );
    }

    #[test]
    fn missing_topic_decodes_as_empty_string() {
        let node: NodeObj = serde_json::from_str(r#"{"id":"1"}"#).unwrap();
        assert_eq!(node.topic, "");
        assert_eq!(node.id, "1");
    }

    #[test]
    fn missing_id_is_a_deserialization_error() {
        assert!(serde_json::from_str::<NodeObj>(r#"{"topic":"x"}"#).is_err());
    }

    #[test]
    fn direction_uses_the_numeric_javascript_encoding() {
        assert_eq!(serde_json::to_string(&Direction::Left).unwrap(), "0");
        assert_eq!(serde_json::to_string(&Direction::Right).unwrap(), "1");
        assert_eq!(
            serde_json::from_str::<Direction>("0").unwrap(),
            Direction::Left
        );
        assert_eq!(
            serde_json::from_str::<Direction>("1").unwrap(),
            Direction::Right
        );
        assert!(serde_json::from_str::<Direction>("2").is_err());
    }

    #[test]
    fn node_style_keeps_known_and_unknown_keys() {
        let style: NodeStyle =
            serde_json::from_str(r##"{"color":"#e87a90","fontSize":"18px","custom":"x"}"##)
                .unwrap();
        assert_eq!(style.color.as_deref(), Some("#e87a90"));
        assert_eq!(style.font_size.as_deref(), Some("18px"));
        assert_eq!(style.extra.get("custom").unwrap(), &serde_json::json!("x"));
        assert!(!style.is_empty());
        assert_eq!(style.len(), 3);
    }

    #[test]
    fn empty_node_style_is_empty_and_serializes_as_object() {
        let style = NodeStyle::default();
        assert!(style.is_empty());
        assert_eq!(style.len(), 0);
        assert_eq!(serde_json::to_string(&style).unwrap(), "{}");
    }

    #[test]
    fn mind_elixir_data_uses_camel_case_keys() {
        let data = MindElixirData {
            node_data: NodeObj {
                topic: "Root".into(),
                id: "r".into(),
                ..Default::default()
            },
            ..Default::default()
        };
        assert_eq!(
            serde_json::to_string(&data).unwrap(),
            r#"{"nodeData":{"topic":"Root","id":"r"}}"#
        );
    }

    #[test]
    fn tags_accept_plain_text_and_objects() {
        let node = NodeObj {
            topic: "x".into(),
            id: "1".into(),
            tags: Some(vec![
                Tag::Text("plain".into()),
                Tag::Object(TagObj {
                    text: "obj".into(),
                    style: None,
                    class_name: Some("c".into()),
                }),
            ]),
            ..Default::default()
        };
        let json = serde_json::to_string(&node).unwrap();
        assert!(json.contains(r#""tags":["plain",{"text":"obj","className":"c"}]"#));
    }

    #[test]
    fn node_obj_round_trips_through_json() {
        let node = NodeObj {
            topic: "Root\nwith break".into(),
            id: "r".into(),
            style: Some(NodeStyle {
                color: Some("#fff".into()),
                ..Default::default()
            }),
            children: Some(vec![]),
            expanded: Some(false),
            direction: Some(Direction::Left),
            metadata: Some(serde_json::json!({"refId": "a"})),
            ..Default::default()
        };
        let text = serde_json::to_string(&node).unwrap();
        let back: NodeObj = serde_json::from_str(&text).unwrap();
        assert_eq!(node, back);
        // `children: []` must survive as an empty array, not as `None`.
        assert_eq!(back.children, Some(vec![]));
    }
}

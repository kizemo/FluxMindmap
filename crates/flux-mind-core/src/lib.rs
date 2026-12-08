//! `flux-mind-core` — a Rust port of the **data layer** of
//! [mind-elixir](https://github.com/SylarLong/mind-elixir) (MIT licensed,
//! vendored read-only in `vendor/mind-elixir`).
//!
//! The crate contains the three pieces of mind-elixir that do not touch the
//! DOM and can therefore be shared between the Tauri backend and any future
//! headless tooling:
//!
//! * [`model`] — the serde data model (`NodeObj`, `Arrow`, `Summary`,
//!   `MindElixirData`). The JSON is byte-compatible with what mind-elixir
//!   reads and writes, so it can be handed to the frontend as is.
//! * [`object_manipulation`] — the tree operations of
//!   `utils/objectManipulation.ts` (insert, remove, move). They address nodes
//!   by *path* instead of by the `parent` pointers of the JavaScript
//!   implementation, because a cyclic parent pointer cannot be part of a
//!   serializable data model.
//! * [`plaintext`] — the line based outline format of
//!   `utils/plaintextToMindElixir.ts` and `utils/mindElixirToPlaintext.ts`.
//!
//! # Example
//!
//! ```
//! use flux_mind_core::plaintext::{mind_elixir_to_plaintext, plaintext_to_mind_elixir};
//!
//! let data = plaintext_to_mind_elixir("- Root\n  - Child\n", "Root").unwrap();
//! assert_eq!(data.node_data.topic, "Root");
//! assert_eq!(mind_elixir_to_plaintext(&data), "- Root\n  - Child\n");
//! ```
//!
//! # Scope
//!
//! Only the data layer is ported. Rendering, layout, the operation history and
//! the tree patch (`utils/treePatch.ts`) are **not** part of this crate.

#![deny(missing_docs)]

pub mod model;
pub mod object_manipulation;
pub mod plaintext;

pub use model::{
    Arrow, ArrowStyle, Delta, Direction, ImageFit, MindElixirData, NodeImage, NodeObj, NodeStyle,
    Summary, SummaryStyle, Tag, TagObj, Uid,
};
pub use object_manipulation::{
    find_path_by_id, get_node_by_id, insert_node, insert_parent_node, is_descendant_or_self,
    move_node, remove_node, InsertPosition, MovePosition, NodePath, TreeError,
};
pub use plaintext::{
    escape_topic, mind_elixir_to_plaintext, plaintext_to_mind_elixir,
    plaintext_to_mind_elixir_with, unescape_topic, PlaintextError,
};

//! Tree manipulation, ported from
//! `vendor/mind-elixir/src/utils/objectManipulation.ts`.
//!
//! ## Why paths instead of object identity
//!
//! The JavaScript implementation navigates the tree through the `parent`
//! pointers that `fillParent` installs on every node. Those pointers form a
//! cycle (a node points at its parent, the parent points at its children), so
//! they cannot be part of a serde data model — and mind-elixir itself never
//! exports them (`NodeObjExport = Omit<NodeObj, 'parent'>`).
//!
//! This port therefore addresses nodes by their **path**: the sequence of
//! child indexes from the root. `[]` is the root, `[0]` its first child and
//! so on. The semantics of every operation are otherwise identical to the
//! JavaScript original, including the quirks documented on the individual
//! functions.

use crate::model::NodeObj;
use std::fmt;

/// Path of a node inside a tree: the child indexes from the root upwards.
///
/// `[]` addresses the root node, `[1, 0]` the first child of the second
/// child of the root.
pub type NodePath = Vec<usize>;

/// Where a new node is inserted relative to an existing one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InsertPosition {
    /// Insert directly before the referenced node.
    Before,
    /// Insert directly after the referenced node.
    After,
}

/// Where a node is moved relative to another one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MovePosition {
    /// Move into the target, as its last child.
    In,
    /// Move before the target, as its previous sibling.
    Before,
    /// Move after the target, as its next sibling.
    After,
}

/// Errors that the tree operations can produce.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TreeError {
    /// The given path does not point at an existing node.
    PathNotFound,
    /// No node with the given id exists in the tree.
    NodeNotFound(String),
}

impl fmt::Display for TreeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            TreeError::PathNotFound => write!(f, "node path not found"),
            TreeError::NodeNotFound(id) => write!(f, "node with id '{id}' not found"),
        }
    }
}

impl std::error::Error for TreeError {}

/// Returns the node at `path`, if it exists.
fn node_at<'a>(node: &'a NodeObj, path: &[usize]) -> Option<&'a NodeObj> {
    match path.split_first() {
        None => Some(node),
        Some((&index, rest)) => {
            let child = node.children.as_ref()?.get(index)?;
            node_at(child, rest)
        }
    }
}

/// Returns the node at `path` mutably, if it exists.
fn node_at_mut<'a>(node: &'a mut NodeObj, path: &[usize]) -> Option<&'a mut NodeObj> {
    match path.split_first() {
        None => Some(node),
        Some((&index, rest)) => {
            let child = node.children.as_mut()?.get_mut(index)?;
            node_at_mut(child, rest)
        }
    }
}

/// Adjusts the path of a node after another node was removed from the tree.
///
/// Removing a node shifts the indexes of all its later siblings down by one.
/// The target of a move can be such a sibling, so its path has to be
/// recomputed — exactly what the JavaScript version does by calling
/// `indexOf(to)` again after `removeNodeObj(from)`.
fn adjust_path_after_removal(to: &[usize], removed: &[usize]) -> NodePath {
    let mut adjusted = to.to_vec();
    let common = adjusted.len().min(removed.len());
    for index in 0..common {
        if adjusted[index] != removed[index] {
            if removed[index] < adjusted[index] {
                adjusted[index] -= 1;
            }
            return adjusted;
        }
    }
    adjusted
}

/// Finds a node by its id (`getObjById` in mind-elixir).
pub fn get_node_by_id<'a>(root: &'a NodeObj, id: &str) -> Option<&'a NodeObj> {
    if root.id == id {
        return Some(root);
    }
    if let Some(children) = &root.children {
        for child in children {
            if let Some(found) = get_node_by_id(child, id) {
                return Some(found);
            }
        }
    }
    None
}

/// Finds the path of the node with the given id.
pub fn find_path_by_id(root: &NodeObj, id: &str) -> Option<NodePath> {
    fn walk(node: &NodeObj, id: &str, prefix: &mut Vec<usize>) -> Option<NodePath> {
        if node.id == id {
            return Some(prefix.clone());
        }
        if let Some(children) = &node.children {
            for (index, child) in children.iter().enumerate() {
                prefix.push(index);
                if let Some(found) = walk(child, id, prefix) {
                    return Some(found);
                }
                prefix.pop();
            }
        }
        None
    }
    walk(root, id, &mut Vec::new())
}

/// Removes the node at `path` from the tree.
///
/// Port of `removeNodeObj`. Returns the number of remaining siblings of the
/// removed node, exactly like the JavaScript function does.
///
/// The root has no parent and therefore no siblings: removing it is a no-op
/// that returns `0`.
pub fn remove_node(root: &mut NodeObj, path: &[usize]) -> Result<usize, TreeError> {
    let (parent_path, index) = match path.split_last() {
        None => return Ok(0),
        Some((&index, parent)) => (parent, index),
    };
    let parent = node_at_mut(root, parent_path).ok_or(TreeError::PathNotFound)?;
    let children = parent.children.as_mut().ok_or(TreeError::PathNotFound)?;
    if index >= children.len() {
        return Err(TreeError::PathNotFound);
    }
    children.remove(index);
    Ok(children.len())
}

/// Inserts `new_node` next to the node at `path`.
///
/// Port of `insertNodeObj`. `InsertPosition::Before` inserts the new node in
/// front of the referenced node, `InsertPosition::After` behind it.
///
/// The root has no siblings, so inserting next to the root is a no-op.
pub fn insert_node(
    root: &mut NodeObj,
    new_node: NodeObj,
    position: InsertPosition,
    path: &[usize],
) -> Result<(), TreeError> {
    let (parent_path, index) = match path.split_last() {
        None => return Ok(()),
        Some((&index, parent)) => (parent, index),
    };
    let parent = node_at_mut(root, parent_path).ok_or(TreeError::PathNotFound)?;
    let children = parent.children.get_or_insert_with(Vec::new);
    let at = match position {
        InsertPosition::Before => index,
        InsertPosition::After => index + 1,
    };
    let at = at.min(children.len());
    children.insert(at, new_node);
    Ok(())
}

/// Replaces the node at `path` with `new_node` and adopts the old node.
///
/// Port of `insertParentNodeObj`: the referenced node becomes the only child
/// of `new_node`, which takes its place among the siblings.
///
/// The root has no siblings, so replacing the root is a no-op.
pub fn insert_parent_node(
    root: &mut NodeObj,
    path: &[usize],
    new_node: NodeObj,
) -> Result<(), TreeError> {
    if path.is_empty() {
        return Ok(());
    }
    let slot = node_at_mut(root, path).ok_or(TreeError::PathNotFound)?;
    let old = std::mem::replace(slot, new_node);
    slot.children = Some(vec![old]);
    Ok(())
}

/// Returns `true` when `to` is `from` itself or lives inside its subtree.
///
/// Port of `isDescendantOrSelf`. Moving a node under itself would turn the
/// data into a cycle, so callers have to reject such a move.
///
/// The JavaScript version walks the `parent` chain and keeps a `Set` of
/// already visited nodes to survive an already corrupted tree. Paths cannot
/// form a cycle, so the prefix comparison below is sufficient.
pub fn is_descendant_or_self(from: &[usize], to: &[usize]) -> bool {
    to.starts_with(from)
}

/// Moves the node at `from` relative to the node at `to`.
///
/// Port of `moveNodeObj`. Returns `false` when the move was rejected, in
/// which case the tree is left untouched — with one exception that is
/// documented on [`MovePosition::Before`] / [`MovePosition::After`].
pub fn move_node(
    root: &mut NodeObj,
    position: MovePosition,
    from: &[usize],
    to: &[usize],
) -> Result<bool, TreeError> {
    if is_descendant_or_self(from, to) {
        return Ok(false);
    }

    // `removeNodeObj(from)` detaches the whole subtree.
    let mut node = node_at_mut(root, from)
        .ok_or(TreeError::PathNotFound)?
        .clone();
    remove_node(root, from)?;

    // The removal may have shifted the target.
    let to = adjust_path_after_removal(to, from);
    let to_direction = node_at(root, &to).and_then(|target| target.direction);

    // `if (!to.parent?.parent)` — true when the target is the root itself or
    // a direct child of the root, i.e. when the target sits on a main branch.
    let target_is_on_main_branch = to.len() <= 1;
    if target_is_on_main_branch {
        node.direction = to_direction;
    }

    match position {
        MovePosition::In => {
            let target = node_at_mut(root, &to).ok_or(TreeError::PathNotFound)?;
            target.children.get_or_insert_with(Vec::new).push(node);
        }
        MovePosition::Before | MovePosition::After => {
            // `if (from.direction !== undefined) from.direction = to.direction`
            // — a node that already has a direction inherits the direction of
            // the target, which also *clears* it when the target has none.
            if !target_is_on_main_branch && node.direction.is_some() {
                node.direction = to_direction;
            }
            if to.is_empty() {
                // The root has no siblings: `getSibling(to)` returns
                // `undefined` and the JavaScript function bails out with
                // `false` — after the node was already removed from the tree.
                return Ok(false);
            }
            let (parent_path, index) = to.split_at(to.len() - 1);
            let parent = node_at_mut(root, parent_path).ok_or(TreeError::PathNotFound)?;
            let children = parent.children.get_or_insert_with(Vec::new);
            let at = match position {
                MovePosition::Before => index[0],
                _ => index[0] + 1,
            };
            let at = at.min(children.len());
            children.insert(at, node);
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Direction;

    fn node(id: &str, children: Option<Vec<NodeObj>>) -> NodeObj {
        NodeObj {
            topic: id.to_string(),
            id: id.to_string(),
            children,
            ..Default::default()
        }
    }

    /// root
    ///  ├─ a
    ///  │   └─ a1
    ///  └─ b
    fn tree() -> NodeObj {
        node(
            "root",
            Some(vec![
                node("a", Some(vec![node("a1", None)])),
                node("b", None),
            ]),
        )
    }

    #[test]
    fn remove_node_detaches_the_subtree_and_returns_the_sibling_count() {
        let mut root = tree();
        assert_eq!(remove_node(&mut root, &[0]).unwrap(), 1);
        let children = root.children.unwrap();
        assert_eq!(children.len(), 1);
        assert_eq!(children[0].id, "b");
    }

    #[test]
    fn remove_node_on_the_root_is_a_no_op() {
        let mut root = tree();
        assert_eq!(remove_node(&mut root, &[]).unwrap(), 0);
        assert_eq!(root.id, "root");
        assert_eq!(root.children.unwrap().len(), 2);
    }

    #[test]
    fn remove_node_reports_an_unknown_path() {
        let mut root = tree();
        assert_eq!(
            remove_node(&mut root, &[7]).unwrap_err(),
            TreeError::PathNotFound
        );
        assert_eq!(
            remove_node(&mut root, &[0, 4]).unwrap_err(),
            TreeError::PathNotFound
        );
    }

    #[test]
    fn insert_node_places_the_node_before_and_after_the_target() {
        let mut root = tree();
        insert_node(&mut root, node("x", None), InsertPosition::Before, &[1]).unwrap();
        let children = root.children.unwrap();
        assert_eq!(
            children.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec!["a", "x", "b"]
        );

        let mut root = tree();
        insert_node(&mut root, node("x", None), InsertPosition::After, &[1]).unwrap();
        let children = root.children.unwrap();
        assert_eq!(
            children.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec!["a", "b", "x"]
        );
    }

    #[test]
    fn insert_node_next_to_the_root_is_a_no_op() {
        let mut root = tree();
        insert_node(&mut root, node("x", None), InsertPosition::After, &[]).unwrap();
        assert_eq!(root.children.unwrap().len(), 2);
    }

    #[test]
    fn insert_parent_node_replaces_the_node_and_adopts_it() {
        let mut root = tree();
        insert_parent_node(&mut root, &[0], node("wrapper", None)).unwrap();
        let children = root.children.unwrap();
        assert_eq!(children[0].id, "wrapper");
        let adopted = children[0].children.as_ref().unwrap();
        assert_eq!(adopted.len(), 1);
        assert_eq!(adopted[0].id, "a");
        // the adopted node keeps its own children
        assert_eq!(adopted[0].children.as_ref().unwrap()[0].id, "a1");
    }

    #[test]
    fn insert_parent_node_on_the_root_is_a_no_op() {
        let mut root = tree();
        insert_parent_node(&mut root, &[], node("wrapper", None)).unwrap();
        assert_eq!(root.id, "root");
    }

    #[test]
    fn is_descendant_or_self_detects_self_descendants_and_ancestors() {
        assert!(is_descendant_or_self(&[0], &[0]));
        assert!(is_descendant_or_self(&[0], &[0, 0]));
        assert!(is_descendant_or_self(&[], &[1, 2]));
        assert!(!is_descendant_or_self(&[0], &[1]));
        assert!(!is_descendant_or_self(&[0, 0], &[0]));
        assert!(!is_descendant_or_self(&[1], &[0, 0]));
    }

    #[test]
    fn move_node_into_a_target_appends_it_as_the_last_child() {
        let mut root = tree();
        assert!(move_node(&mut root, MovePosition::In, &[1], &[0]).unwrap());
        let a = &root.children.as_ref().unwrap()[0];
        let children = a.children.as_ref().unwrap();
        assert_eq!(children.len(), 2);
        assert_eq!(children[0].id, "a1");
        assert_eq!(children[1].id, "b");
        // the old parent lost the child
        assert_eq!(root.children.as_ref().unwrap().len(), 1);
    }

    #[test]
    fn move_node_before_and_after_the_target() {
        let mut root = tree();
        assert!(move_node(&mut root, MovePosition::Before, &[1], &[0]).unwrap());
        let children = root.children.as_ref().unwrap();
        assert_eq!(
            children.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec!["b", "a"]
        );

        let mut root = tree();
        assert!(move_node(&mut root, MovePosition::After, &[0], &[1]).unwrap());
        let children = root.children.as_ref().unwrap();
        assert_eq!(
            children.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec!["b", "a"]
        );
    }

    #[test]
    fn move_node_rejects_moving_a_node_into_its_own_subtree() {
        let mut root = tree();
        assert!(!move_node(&mut root, MovePosition::In, &[0], &[0, 0]).unwrap());
        assert!(!move_node(&mut root, MovePosition::In, &[0], &[0]).unwrap());
        // the tree is untouched
        assert_eq!(root.children.as_ref().unwrap().len(), 2);
        assert_eq!(
            root.children.as_ref().unwrap()[0]
                .children
                .as_ref()
                .unwrap()[0]
                .id,
            "a1"
        );
    }

    #[test]
    fn move_node_adopts_the_direction_of_a_main_branch_target() {
        let mut root = tree();
        root.children.as_mut().unwrap()[0].direction = Some(Direction::Left);
        assert!(move_node(&mut root, MovePosition::In, &[1], &[0]).unwrap());
        let moved = &root.children.as_ref().unwrap()[0]
            .children
            .as_ref()
            .unwrap()[1];
        assert_eq!(moved.direction, Some(Direction::Left));
    }

    #[test]
    fn move_node_clears_the_direction_when_the_target_is_deeper() {
        // `if (from.direction !== undefined) from.direction = to.direction` — the
        // deeper target has no direction, so the moved node loses its own.
        let mut root = tree();
        root.children.as_mut().unwrap()[1].direction = Some(Direction::Right);
        assert!(move_node(&mut root, MovePosition::After, &[1], &[0, 0]).unwrap());
        let moved = &root.children.as_ref().unwrap()[0]
            .children
            .as_ref()
            .unwrap()[1];
        assert_eq!(moved.id, "b");
        assert_eq!(moved.direction, None);
    }

    #[test]
    fn move_node_keeps_the_direction_when_it_is_moved_into_a_deeper_target() {
        // The `in` branch never touches the direction of a node whose target is
        // not on a main branch.
        let mut root = tree();
        root.children.as_mut().unwrap()[1].direction = Some(Direction::Right);
        assert!(move_node(&mut root, MovePosition::In, &[1], &[0, 0]).unwrap());
        let moved = &root.children.as_ref().unwrap()[0]
            .children
            .as_ref()
            .unwrap()[0]
            .children
            .as_ref()
            .unwrap()[0];
        assert_eq!(moved.id, "b");
        assert_eq!(moved.direction, Some(Direction::Right));
    }

    #[test]
    fn move_node_keeps_the_direction_when_the_moved_node_has_none() {
        let mut root = tree();
        assert!(move_node(&mut root, MovePosition::In, &[1], &[0, 0]).unwrap());
        let moved = &root.children.as_ref().unwrap()[0]
            .children
            .as_ref()
            .unwrap()[0]
            .children
            .as_ref()
            .unwrap()[0];
        assert_eq!(moved.id, "b");
        assert_eq!(moved.direction, None);
    }

    #[test]
    fn move_node_before_the_root_returns_false_and_detaches_the_node() {
        let mut root = tree();
        assert!(!move_node(&mut root, MovePosition::Before, &[1], &[]).unwrap());
        // the node was already removed from the tree by the JavaScript version
        assert_eq!(root.children.as_ref().unwrap().len(), 1);
    }

    #[test]
    fn move_node_can_promote_a_node_to_a_sibling_of_its_parent() {
        let mut root = tree();
        assert!(move_node(&mut root, MovePosition::After, &[0, 0], &[0]).unwrap());
        let children = root.children.as_ref().unwrap();
        assert_eq!(
            children.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec!["a", "a1", "b"]
        );
    }

    #[test]
    fn get_node_by_id_and_find_path_by_id() {
        let root = tree();
        assert_eq!(get_node_by_id(&root, "a1").unwrap().id, "a1");
        assert!(get_node_by_id(&root, "nope").is_none());
        assert_eq!(find_path_by_id(&root, "a1").unwrap(), vec![0, 0]);
        assert_eq!(find_path_by_id(&root, "root").unwrap(), Vec::<usize>::new());
        assert!(find_path_by_id(&root, "nope").is_none());
    }
}

type Tree = { value: number } | { feature: number; threshold: number; left: Tree; right: Tree };
export type TreeEnsemble = { initial: number; step: number; trees: Tree[] };

function treeValue(tree: Tree, features: readonly number[]): number {
  while ('feature' in tree) tree = features[tree.feature] <= tree.threshold ? tree.left : tree.right;
  return tree.value;
}

export function predictTrees(model: TreeEnsemble, features: readonly number[]) {
  return model.trees.reduce((sum, tree) => sum + model.step * treeValue(tree, features), model.initial);
}

function mean(values: readonly number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function fitTreeEnsemble(features: readonly number[][], targets: readonly number[],
    { depth, rounds }: { depth: number; rounds: number }): TreeEnsemble {
  const samples = targets.map((_, index) => index);
  const minLeaf = 8;
  const initial = mean(targets);
  const step = .16;
  const fitted = targets.map(() => initial);
  const trees: Tree[] = [];

  function fitTree(indices: number[], residual: readonly number[], remaining: number): Tree {
    const leaf = { value: mean(indices.map(index => residual[index])) };
    if (remaining === 0 || indices.length < 2 * minLeaf) return leaf;
    const total = leaf.value * indices.length;
    let best = { gain: 1e-9, feature: -1, threshold: 0 };
    for (let feature = 0; feature < features[0].length; feature++) {
      const ordered = [...indices].sort((a, b) => features[a][feature] - features[b][feature]);
      let sum = 0;
      for (let split = 1; split <= ordered.length - minLeaf; split++) {
        const before = ordered[split - 1];
        sum += residual[before];
        const value = features[before][feature];
        const next = features[ordered[split]][feature];
        if (split < minLeaf || value === next) continue;
        const gain = sum ** 2 / split + (total - sum) ** 2 / (ordered.length - split) - total * leaf.value;
        if (gain > best.gain) best = { gain, feature, threshold: (value + next) / 2 };
      }
    }
    if (best.feature === -1) return leaf;
    const { feature, threshold } = best;
    const left: number[] = [], right: number[] = [];
    for (const index of indices) (features[index][feature] <= threshold ? left : right).push(index);
    return { feature, threshold, left: fitTree(left, residual, remaining - 1), right: fitTree(right, residual, remaining - 1) };
  }

  for (let round = 0; round < rounds; round++) {
    const residual = targets.map((target, index) => target - fitted[index]);
    const tree = fitTree(samples, residual, depth);
    trees.push(tree);
    for (const index of samples) fitted[index] += step * treeValue(tree, features[index]);
  }
  return { initial, step, trees };
}

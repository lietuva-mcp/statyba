import { answer, group, heading, labelled, NONE, part, sourceLine, table } from '#mcp/markdown'
import {
  type Building,
  CONDITION_SOURCE,
  type Condition,
  type Inspection,
} from '#statyba/condition'
import { howMany, noneFound, yesNo } from '#statyba/found'

const WEAR_COLUMNS = ['Element', 'Service life (years)', 'Wear', 'Assessed']

const RISK_COLUMNS = ['Element', 'Category', 'Risk score', 'Score', 'Max score', 'Critical']

/**
 * The assessed buildings as Markdown, each under its address: its scores, its elements' wear and each inspection's
 * scores as tables, a table left out where the data bank has none; the source last. Or the one sentence saying none.
 */
export function conditionMarkdown(found: Condition, read: Date): string {
  const { searched, buildings, complete } = found
  if (buildings.length === 0) return noneFound(`assessed building at ${searched}`, complete)
  return answer([
    heading(`Building condition: ${searched}, ${howMany(buildings.length, complete)}`),
    ...buildings.map(buildingOf),
    sourceLine(CONDITION_SOURCE, read),
  ])
}

function buildingOf(building: Building): string {
  const scores = [
    labelled('Built', building.built),
    labelled('Wear score', building.wear_score),
    labelled('Risk score', building.risk_score),
    labelled('Recorded', building.as_of),
  ]
  const wear = building.element_wear.map((w) => [
    w.element,
    w.service_life_years,
    w.wear,
    w.assessed,
  ])
  return group(building.address ?? NONE, [
    scores.join('\n'),
    ...(wear.length === 0 ? [] : [part('Element wear', [table(WEAR_COLUMNS, wear)])]),
    ...building.inspections.map(inspectionOf),
  ])
}

function inspectionOf(inspection: Inspection): string {
  const risks = inspection.risks.map((r) => [
    r.element,
    r.category,
    r.risk_score,
    r.score,
    r.max_score,
    yesNo(r.critical),
  ])
  return part(`Inspection ${inspection.document}`, [
    [labelled('Type', inspection.type), labelled('Date', inspection.date)].join('\n'),
    table(RISK_COLUMNS, risks),
  ])
}

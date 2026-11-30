import ExperimentPanel from './ExperimentPanel';
import ResearchEvidence from './ResearchEvidence';
import JunctionCalibrationEvidence from './JunctionCalibrationEvidence';
import MultiJunctionEvidence from './MultiJunctionEvidence';
import TurnFairnessEvidence from './TurnFairnessEvidence';
import ScenarioReplay from './ScenarioReplay';
import CorridorPilotPanel from './CorridorPilotPanel';
import CorridorForecastPanel from './CorridorForecastPanel';
import {useCity} from './store';

export default function ResearchLab() {
  const scenario = useCity(s => s.sim.scenario);
  const junctionMode = useCity(s => s.sim.junctionMode);

  return <>
    <ExperimentPanel scenario={scenario} junctionMode={junctionMode}/>
    <ScenarioReplay/>
    <CorridorPilotPanel/>
    <CorridorForecastPanel/>
    <ResearchEvidence/>
    <JunctionCalibrationEvidence/>
    <MultiJunctionEvidence/>
    <TurnFairnessEvidence/>
  </>;
}

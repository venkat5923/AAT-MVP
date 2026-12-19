import {
  Tractor, Droplets, Plane, Cog, ShoppingBag, Headphones, Wheat, Sprout,
  Cloud, Flame, Leaf, Package, FlaskConical, Filter, Cpu, Wrench,
  Zap, Battery, Bug, Map, Microscope, Trees, Video, Settings, Truck, Factory,
} from 'lucide-react';

interface IconProps {
  name?: string;
  size?: number;
}

export function AppIcon({ name = 'package', size = 20 }: IconProps) {
  const props = { size, 'aria-hidden': true as const };
  switch (name) {
    case 'tractor': return <Tractor {...props} />;
    case 'droplets': return <Droplets {...props} />;
    case 'plane': return <Plane {...props} />;
    case 'cog': return <Cog {...props} />;
    case 'store': return <ShoppingBag {...props} />;
    case 'support': return <Headphones {...props} />;
    case 'wheat':
    case 'corn': return <Wheat {...props} />;
    case 'sprout':
    case 'seed': return <Sprout {...props} />;
    case 'cloud': return <Cloud {...props} />;
    case 'flame': return <Flame {...props} />;
    case 'leaf': return <Leaf {...props} />;
    case 'flask': return <FlaskConical {...props} />;
    case 'filter': return <Filter {...props} />;
    case 'cpu': return <Cpu {...props} />;
    case 'wrench':
    case 'cylinder': return <Wrench {...props} />;
    case 'zap': return <Zap {...props} />;
    case 'battery': return <Battery {...props} />;
    case 'bug': return <Bug {...props} />;
    case 'map': return <Map {...props} />;
    case 'microscope': return <Microscope {...props} />;
    case 'trees': return <Trees {...props} />;
    case 'video': return <Video {...props} />;
    case 'settings': return <Settings {...props} />;
    case 'truck': return <Truck {...props} />;
    case 'factory': return <Factory {...props} />;
    default: return <Package {...props} />;
  }
}

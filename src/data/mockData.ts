export interface Delivery {
  id: string;
  trackingNumber: string;
  shipmentNumber?: string;
  status: 'new' | 'pending' | 'scheduled' | 'active' | 'picked_up' | 'in_transit' | 'out_for_delivery' | 'attempted' | 'delivered' | 'completed' | 'cancelled' | 'failed';
  customerName: string;
  customerPhone: string;
  pickupAddress: string;
  pickupCoords: { lat: number; lng: number };
  deliveryCoords?: { lat: number; lng: number };
  deliveryAddress: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
  vehicleType?: string;
  vendorId: string;
  vendorName: string;
  vendorContactName?: string;
  vendorPhone?: string;
  vendorEmail?: string;
  recipientName?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  deliveryType?: string;
  itemDescription?: string;
  packageSize?: string;
  specialInstructions?: string;
  estimatedDelivery: string;
  actualDelivery?: string;
  pickupTime?: string;
  driverNotes?: string;
  amount: number;
  weight: number;
  estimatedDistanceMiles?: number;
  estimatedDriveMinutes?: number;
  createdAt: string;
  isDemo?: boolean;
  /** ISO timestamp when driver was assigned */
  assignedAt?: string;
  /** ISO timestamp when driver accepted the assignment */
  acceptedAt?: string;
  driverPayout?: {
    type: 'percentage' | 'contracted' | 'flat';
    value: number;
  };
  pod?: {
    recipientSignature?: string;
    deliveryPhotos?: string[];
    recipientPrintedName?: string;
    deliveredAt?: string;
    gpsAddress?: string;
    driverNotes?: string;
  };
}

export interface Driver {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: 'online' | 'offline' | 'busy' | 'on_break';
  active?: boolean;
  vehicleType: string;
  vehicleCategory: 'sedan' | 'suv' | 'truck' | 'van';
  vehiclePlate: string;
  rating: number;
  totalDeliveries: number;
  currentLocation?: { lat: number; lng: number };
  currentHeading?: number | null;
  currentSpeed?: number | null;
  lastGpsAt?: string | null;
  distanceMiles?: number;
  earningsToday: number;
  joinedAt: string;
  address?: string | null;
}

export interface Vendor {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  status: 'active' | 'inactive' | 'suspended';
  totalOrders: number;
  rating: number;
  commissionRate: number;
  joinedAt: string;
  company?: string;
  authUserId?: string;
  loginEmail?: string;
  accountStatus?: 'pending' | 'active' | 'suspended' | 'inactive';
  lastLoginAt?: string | null;
  invitationSentAt?: string | null;
  invitationCount?: number;
  lastInvitationSentAt?: string | null;
  invitedBy?: string | null;
  passwordResetAt?: string | null;
  // Company info
  facilityName?: string | null;
  companyType?: string | null;
  website?: string | null;
  taxId?: string | null;
  businessLicense?: string | null;
  // Primary contact
  supervisorName?: string | null;
  primaryContactName?: string | null;
  jobTitle?: string | null;
  contactEmail?: string | null;
  officePhone?: string | null;
  mobilePhone?: string | null;
  // Address
  streetAddress?: string | null;
  suiteUnit?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  country?: string | null;
  // Branding
  logoUrl?: string | null;
  // Billing
  billingContact?: string | null;
  billingEmail?: string | null;
  billingAddress?: string | null;
  paymentTerms?: string | null;
  taxExempt?: boolean;
  defaultInvoiceSettings?: Record<string, unknown> | null;
  // Delivery preferences
  preferredPickupHours?: string | null;
  preferredDeliveryHours?: string | null;
  appointmentRequired?: boolean;
  signatureRequired?: boolean;
  liftgateRequired?: boolean;
  temperatureControlled?: boolean;
  fragileHandling?: boolean;
  afterHoursDeliveries?: boolean;
  // Meta
  createdBy?: string | null;
}

export interface VendorNote {
  id: string;
  vendorId: string;
  content: string;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VendorDocument {
  id: string;
  vendorId: string;
  fileName: string;
  fileType: string | null;
  fileSize: number | null;
  storagePath: string;
  documentType: string | null;
  uploadedBy: string | null;
  createdAt: string;
}

export interface VendorLocation {
  id: string;
  vendorId: string;
  locationName: string;
  locationType: string | null;
  streetAddress: string | null;
  suiteUnit: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  country: string | null;
  contactPerson: string | null;
  phone: string | null;
  hoursOfOperation: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VendorActivity {
  id: string;
  vendorId: string;
  action: string;
  actorName: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  totalOrders: number;
  totalSpent: number;
  lastOrderDate: string;
  status: 'active' | 'inactive';
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  vendorId: string;
  vendorName: string;
  amount: number;
  tax: number;
  total: number;
  status: 'pending' | 'paid' | 'overdue' | 'cancelled';
  dueDate: string;
  paidDate?: string;
  items: { description: string; quantity: number; unitPrice: number }[];
}

export interface Payment {
  id: string;
  transactionId: string;
  type: 'incoming' | 'outgoing';
  amount: number;
  method: 'card' | 'bank_transfer' | 'cash' | 'wallet';
  status: 'completed' | 'pending' | 'failed' | 'refunded';
  entityType: 'customer' | 'vendor' | 'driver';
  entityName: string;
  description: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  read: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  customerName: string;
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  userCount: number;
}

export interface ActivityFeedItem {
  id: string;
  type: 'delivery' | 'driver' | 'payment' | 'alert' | 'system';
  message: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export const mockDeliveries: Delivery[] = [
  { id: 'd1', trackingNumber: 'CGO-782341', status: 'in_transit', customerName: 'Sarah Johnson', customerPhone: '+1 555-0101', pickupAddress: '6801 Hollywood Blvd, Los Angeles, CA 90028', pickupCoords: { lat: 34.1016, lng: -118.3405 }, deliveryAddress: '456 N Cahuenga Blvd, Los Angeles, CA 90038', driverId: 'drv1', driverName: 'Mike Chen', vendorId: 'v1', vendorName: 'QuickMart LA', estimatedDelivery: '2026-06-27T18:30:00Z', pickupTime: '2026-06-27T14:12:00Z', amount: 24.50, weight: 2.3, createdAt: '2026-06-27T14:00:00Z' },
  { id: 'd2', trackingNumber: 'CGO-782342', status: 'out_for_delivery', customerName: 'David Park', customerPhone: '+1 555-0102', pickupAddress: '3100 Wilshire Blvd, Los Angeles, CA 90010', pickupCoords: { lat: 34.0607, lng: -118.2944 }, deliveryAddress: '1200 S Flower St, Los Angeles, CA 90015', driverId: 'drv2', driverName: 'Lisa Wang', vendorId: 'v2', vendorName: 'BurgerHub LA', estimatedDelivery: '2026-06-27T19:00:00Z', pickupTime: '2026-06-27T15:18:00Z', amount: 18.75, weight: 1.5, createdAt: '2026-06-27T15:00:00Z' },
  { id: 'd3', trackingNumber: 'CGO-782343', status: 'delivered', customerName: 'Emily Davis', customerPhone: '+1 555-0103', pickupAddress: '8500 Beverly Blvd, Los Angeles, CA 90048', pickupCoords: { lat: 34.0756, lng: -118.3799 }, deliveryAddress: '9200 Sunset Blvd, West Hollywood, CA 90069', driverId: 'drv3', driverName: 'James Wilson', vendorId: 'v3', vendorName: 'GreenLeaf Grocery', estimatedDelivery: '2026-06-27T17:00:00Z', actualDelivery: '2026-06-27T16:45:00Z', amount: 42.00, weight: 5.1, createdAt: '2026-06-27T12:00:00Z' },
  { id: 'd4', trackingNumber: 'CGO-782344', status: 'pending', customerName: 'Michael Brown', customerPhone: '+1 555-0104', pickupAddress: '1 World Way, Los Angeles, CA 90045', pickupCoords: { lat: 33.9416, lng: -118.4085 }, deliveryAddress: '12015 E Imperial Hwy, Norwalk, CA 90650', vendorId: 'v1', vendorName: 'QuickMart LA', estimatedDelivery: '2026-06-27T20:00:00Z', amount: 31.25, weight: 3.2, createdAt: '2026-06-27T16:00:00Z' },
  { id: 'd5', trackingNumber: 'CGO-782345', status: 'picked_up', customerName: 'Jessica Lee', customerPhone: '+1 555-0105', pickupAddress: '700 W 7th St, Los Angeles, CA 90017', pickupCoords: { lat: 34.0479, lng: -118.2587 }, deliveryAddress: '400 S Spring St, Los Angeles, CA 90013', driverId: 'drv1', driverName: 'Mike Chen', vendorId: 'v4', vendorName: 'Sushi Palace', estimatedDelivery: '2026-06-27T19:30:00Z', pickupTime: '2026-06-27T15:42:00Z', driverNotes: 'Customer requested leave at door. Building has no buzzer — will call ahead before arrival.', amount: 56.00, weight: 1.8, createdAt: '2026-06-27T15:30:00Z' },
  { id: 'd6', trackingNumber: 'CGO-782346', status: 'in_transit', customerName: 'Robert Taylor', customerPhone: '+1 555-0106', pickupAddress: '3750 S Figueroa St, Los Angeles, CA 90007', pickupCoords: { lat: 34.0178, lng: -118.2848 }, deliveryAddress: '3600 S Grand Ave, Los Angeles, CA 90007', driverId: 'drv4', driverName: 'Anna Kowalski', vendorId: 'v2', vendorName: 'BurgerHub LA', estimatedDelivery: '2026-06-27T20:30:00Z', pickupTime: '2026-06-27T16:41:00Z', driverNotes: 'Traffic on Figueroa — running approx. 10 min behind. Customer has been notified.', amount: 15.99, weight: 1.1, createdAt: '2026-06-27T16:30:00Z' },
  { id: 'd7', trackingNumber: 'CGO-782347', status: 'delivered', customerName: 'Amanda White', customerPhone: '+1 555-0107', pickupAddress: '11520 Santa Monica Blvd, Los Angeles, CA 90025', pickupCoords: { lat: 34.0481, lng: -118.4698 }, deliveryAddress: '1601 Wilshire Blvd, Santa Monica, CA 90403', driverId: 'drv2', driverName: 'Lisa Wang', vendorId: 'v5', vendorName: 'Pizza Roma', estimatedDelivery: '2026-06-27T16:00:00Z', actualDelivery: '2026-06-27T15:50:00Z', amount: 38.50, weight: 2.7, createdAt: '2026-06-27T13:00:00Z' },
  { id: 'd8', trackingNumber: 'CGO-782348', status: 'failed', customerName: 'Chris Martin', customerPhone: '+1 555-0108', pickupAddress: '4650 Hollywood Blvd, Los Angeles, CA 90027', pickupCoords: { lat: 34.0994, lng: -118.2960 }, deliveryAddress: '1750 N Vermont Ave, Los Angeles, CA 90027', driverId: 'drv3', driverName: 'James Wilson', vendorId: 'v3', vendorName: 'GreenLeaf Grocery', estimatedDelivery: '2026-06-27T17:30:00Z', amount: 22.00, weight: 1.9, createdAt: '2026-06-27T14:30:00Z' },
  { id: 'd9', trackingNumber: 'CGO-782349', status: 'pending', customerName: 'Laura Garcia', customerPhone: '+1 555-0109', pickupAddress: '6333 W 3rd St, Los Angeles, CA 90036', pickupCoords: { lat: 34.0719, lng: -118.3594 }, deliveryAddress: '7550 Melrose Ave, Los Angeles, CA 90046', vendorId: 'v4', vendorName: 'Sushi Palace', estimatedDelivery: '2026-06-27T21:00:00Z', amount: 45.75, weight: 2.0, createdAt: '2026-06-27T17:00:00Z' },
  { id: 'd11', trackingNumber: 'CGO-782351', status: 'pending', customerName: 'SSF Imported Auto Parts LLC', customerPhone: '+1 310-522-0110', pickupAddress: 'SSF Imported Auto Parts LLC, 21175 Main St #A, Carson, CA 90745', pickupCoords: { lat: 33.8302, lng: -118.2717 }, deliveryAddress: 'SSF Imported Auto Parts LLC, 14250 Myford Rd, Irvine, CA 92606', vendorId: 'v9', vendorName: 'SSF Imported Auto Parts LLC', estimatedDelivery: '2026-06-28T14:00:00Z', amount: 450.00, weight: 28.5, createdAt: '2026-06-28T08:30:00Z', driverPayout: { type: 'percentage', value: 65 } },
  { id: 'd12', trackingNumber: 'CGO-782352', status: 'pending', customerName: 'SSF Imported Auto Parts LLC', customerPhone: '+1 949-863-9090', pickupAddress: 'SSF Imported Auto Parts LLC, 14250 Myford Rd, Irvine, CA 92606', pickupCoords: { lat: 33.6839, lng: -117.7762 }, deliveryAddress: 'SSF Imported Auto Parts LLC, 606 Nancy Ridge Dr #200, San Diego, CA 92121', vendorId: 'v9', vendorName: 'SSF Imported Auto Parts LLC', estimatedDelivery: '2026-06-28T17:00:00Z', amount: 450.00, weight: 34.0, createdAt: '2026-06-28T09:00:00Z', driverPayout: { type: 'contracted', value: 300 } },
  { id: 'd13', trackingNumber: 'CGO-782353', status: 'pending', customerName: 'Delta Airlines Passenger', customerPhone: '+1 555-3200', pickupAddress: 'Delta Airlines – Long Beach Airport (LGB), 4100 Donald Douglas Dr, Long Beach, CA 90808', pickupCoords: { lat: 33.8177, lng: -118.1517 }, deliveryAddress: '2847 Elm Ave, Long Beach, CA 90806', vendorId: 'v10', vendorName: 'Delta Airlines', estimatedDelivery: '2026-06-28T13:30:00Z', amount: 50.00, weight: 12.0, createdAt: '2026-06-28T11:00:00Z', driverNotes: '1 pc luggage, medium size', driverPayout: { type: 'flat', value: 25 } },
  { id: 'd14', trackingNumber: 'CGO-782354', status: 'pending', customerName: 'Delta Airlines Passenger', customerPhone: '+1 555-3201', pickupAddress: 'Delta Airlines – Long Beach Airport (LGB), 4100 Donald Douglas Dr, Long Beach, CA 90808', pickupCoords: { lat: 33.8177, lng: -118.1517 }, deliveryAddress: '1553 Linden Ave, Long Beach, CA 90813', vendorId: 'v10', vendorName: 'Delta Airlines', estimatedDelivery: '2026-06-28T14:00:00Z', amount: 50.00, weight: 12.0, createdAt: '2026-06-28T11:15:00Z', driverNotes: '1 pc luggage, medium size', driverPayout: { type: 'flat', value: 25 } },
  { id: 'd15', trackingNumber: 'CGO-782355', status: 'pending', customerName: 'Southwest Passenger', customerPhone: '+1 555-3300', pickupAddress: 'Southwest Airlines – Long Beach Airport (LGB), 4100 Donald Douglas Dr, Long Beach, CA 90808', pickupCoords: { lat: 33.8177, lng: -118.1517 }, deliveryAddress: '4218 Emerald St, Torrance, CA 90503', vendorId: 'v11', vendorName: 'Southwest Airlines', estimatedDelivery: '2026-06-28T15:00:00Z', amount: 50.00, weight: 14.5, createdAt: '2026-06-28T11:30:00Z', driverNotes: '1 pc luggage, medium size', driverPayout: { type: 'flat', value: 25 } },
  { id: 'd10', trackingNumber: 'CGO-782350', status: 'out_for_delivery', customerName: 'Kevin Murphy', customerPhone: '+1 555-0110', pickupAddress: '12312 Venice Blvd, Los Angeles, CA 90066', pickupCoords: { lat: 33.9964, lng: -118.4165 }, deliveryAddress: '4716 Lincoln Blvd, Marina Del Rey, CA 90292', driverId: 'drv5', driverName: 'David Kim', vendorId: 'v5', vendorName: 'Pizza Roma', estimatedDelivery: '2026-06-27T18:00:00Z', pickupTime: '2026-06-27T15:10:00Z', driverNotes: 'Package is oversized — customer asked me to ring twice. Front door is around the side gate.', amount: 29.99, weight: 3.5, createdAt: '2026-06-27T15:00:00Z' },
];

export const mockDrivers: Driver[] = [
  { id: 'drv1', name: 'Mike Chen', email: 'mike.chen@cargolio.com', phone: '+1 555-1001', status: 'busy', vehicleType: 'Toyota Prius', vehicleCategory: 'sedan', vehiclePlate: 'CGO-101', rating: 4.8, totalDeliveries: 1247, currentLocation: { lat: 33.8358, lng: -118.2833 }, distanceMiles: 1.2, earningsToday: 145.50, joinedAt: '2024-03-15' },
  { id: 'drv2', name: 'Lisa Wang', email: 'lisa.wang@cargolio.com', phone: '+1 555-1002', status: 'online', vehicleType: 'Honda Civic', vehicleCategory: 'sedan', vehiclePlate: 'CGO-102', rating: 4.9, totalDeliveries: 2103, currentLocation: { lat: 33.7701, lng: -118.1937 }, distanceMiles: 0.8, earningsToday: 98.00, joinedAt: '2023-11-02' },
  { id: 'drv3', name: 'James Wilson', email: 'james.wilson@cargolio.com', phone: '+1 555-1003', status: 'on_break', vehicleType: 'Ford Transit', vehicleCategory: 'van', vehiclePlate: 'CGO-103', rating: 4.6, totalDeliveries: 892, currentLocation: { lat: 33.6846, lng: -117.8265 }, distanceMiles: 2.1, earningsToday: 76.25, joinedAt: '2025-01-10' },
  { id: 'drv4', name: 'Anna Kowalski', email: 'anna.kowalski@cargolio.com', phone: '+1 555-1004', status: 'busy', vehicleType: 'Nissan Leaf', vehicleCategory: 'sedan', vehiclePlate: 'CGO-104', rating: 4.7, totalDeliveries: 1567, currentLocation: { lat: 33.9425, lng: -118.4081 }, distanceMiles: 1.9, earningsToday: 112.00, joinedAt: '2024-07-22' },
  { id: 'drv5', name: 'David Kim', email: 'david.kim@cargolio.com', phone: '+1 555-1005', status: 'online', vehicleType: 'Tesla Model 3', vehicleCategory: 'sedan', vehiclePlate: 'CGO-105', rating: 4.9, totalDeliveries: 1890, currentLocation: { lat: 33.8025, lng: -118.1456 }, distanceMiles: 1.4, earningsToday: 134.75, joinedAt: '2023-08-14' },
  { id: 'drv6', name: 'Sophia Martinez', email: 'sophia.martinez@cargolio.com', phone: '+1 555-1006', status: 'offline', vehicleType: 'Chevy Bolt', vehicleCategory: 'sedan', vehiclePlate: 'CGO-106', rating: 4.5, totalDeliveries: 678, currentLocation: { lat: 33.8958, lng: -118.2201 }, distanceMiles: 3.5, earningsToday: 0, joinedAt: '2025-04-01' },
  { id: 'drv7', name: 'Ryan Thompson', email: 'ryan.thompson@cargolio.com', phone: '+1 555-1007', status: 'online', vehicleType: 'Toyota 4Runner', vehicleCategory: 'suv', vehiclePlate: 'CGO-107', rating: 4.8, totalDeliveries: 1345, currentLocation: { lat: 33.8840, lng: -118.3096 }, distanceMiles: 2.6, earningsToday: 89.50, joinedAt: '2024-01-20' },
  { id: 'drv8', name: 'Olivia Brown', email: 'olivia.brown@cargolio.com', phone: '+1 555-1008', status: 'offline', vehicleType: 'Ford F-150', vehicleCategory: 'truck', vehiclePlate: 'CGO-108', rating: 4.7, totalDeliveries: 1023, currentLocation: { lat: 33.8353, lng: -117.9145 }, distanceMiles: 4.2, earningsToday: 67.00, joinedAt: '2024-09-05' },
  { id: 'drv9', name: 'Carlos Rivera', email: 'carlos.r@cargolio.com', phone: '+1 555-1009', status: 'online', vehicleType: 'RAM ProMaster', vehicleCategory: 'van', vehiclePlate: 'CGO-109', rating: 4.6, totalDeliveries: 734, currentLocation: { lat: 33.8639, lng: -118.0647 }, distanceMiles: 3.1, earningsToday: 72.00, joinedAt: '2025-02-10' },
  { id: 'drv10', name: 'Tanya Lewis', email: 'tanya.l@cargolio.com', phone: '+1 555-1010', status: 'offline', vehicleType: 'Chevy Silverado', vehicleCategory: 'truck', vehiclePlate: 'CGO-110', rating: 4.5, totalDeliveries: 512, currentLocation: { lat: 33.8358, lng: -118.3400 }, distanceMiles: 5.0, earningsToday: 0, joinedAt: '2025-05-01' },
];

export const mockVendors: Vendor[] = [
  { id: 'v1', name: 'QuickMart LA', email: 'orders@quickmartla.com', phone: '+1 555-2001', address: '6801 Hollywood Blvd, Los Angeles, CA 90028', status: 'active', totalOrders: 4523, rating: 4.7, commissionRate: 15, joinedAt: '2023-06-01' },
  { id: 'v2', name: 'BurgerHub LA', email: 'support@burgerhubla.com', phone: '+1 555-2002', address: '3100 Wilshire Blvd, Los Angeles, CA 90010', status: 'active', totalOrders: 3891, rating: 4.5, commissionRate: 12, joinedAt: '2023-08-15' },
  { id: 'v3', name: 'GreenLeaf Grocery', email: 'hello@greenleaf.com', phone: '+1 555-2003', address: '8500 Beverly Blvd, Los Angeles, CA 90048', status: 'active', totalOrders: 2156, rating: 4.8, commissionRate: 18, joinedAt: '2024-01-10' },
  { id: 'v4', name: 'Sushi Palace', email: 'info@sushipalace.com', phone: '+1 555-2004', address: '6333 W 3rd St, Los Angeles, CA 90036', status: 'active', totalOrders: 1678, rating: 4.9, commissionRate: 14, joinedAt: '2024-03-22' },
  { id: 'v5', name: 'Pizza Roma', email: 'orders@pizzaroma.com', phone: '+1 555-2005', address: '11520 Santa Monica Blvd, Los Angeles, CA 90025', status: 'active', totalOrders: 2987, rating: 4.6, commissionRate: 12, joinedAt: '2023-10-05' },
  { id: 'v6', name: 'Taco Fiesta', email: 'hola@tacofiesta.com', phone: '+1 555-2006', address: '3750 S Figueroa St, Los Angeles, CA 90007', status: 'inactive', totalOrders: 890, rating: 4.3, commissionRate: 15, joinedAt: '2024-05-18' },
  { id: 'v7', name: 'Pho Real', email: 'contact@phoreal.com', phone: '+1 555-2007', address: '700 W 7th St, Los Angeles, CA 90017', status: 'active', totalOrders: 1234, rating: 4.7, commissionRate: 13, joinedAt: '2024-02-28' },
  { id: 'v8', name: 'Cafe Mocha', email: 'hello@cafemocha.com', phone: '+1 555-2008', address: '1200 S Flower St, Los Angeles, CA 90015', status: 'suspended', totalOrders: 567, rating: 3.9, commissionRate: 16, joinedAt: '2024-06-10' },
  { id: 'v9', name: 'SSF Imported Auto Parts LLC', email: 'orders@ssfimportedautoparts.com', phone: '+1 310-522-0110', address: '21175 Main St #A, Carson, CA 90745', status: 'active', totalOrders: 312, rating: 4.8, commissionRate: 10, joinedAt: '2025-03-01' },
  { id: 'v10', name: 'Delta Airlines', email: 'logistics@delta.com', phone: '+1 800-221-1212', address: '4100 Donald Douglas Dr, Long Beach, CA 90808', status: 'active', totalOrders: 88, rating: 4.6, commissionRate: 8, joinedAt: '2026-01-15' },
  { id: 'v11', name: 'Southwest Airlines', email: 'logistics@southwest.com', phone: '+1 800-435-9792', address: '4100 Donald Douglas Dr, Long Beach, CA 90808', status: 'active', totalOrders: 74, rating: 4.7, commissionRate: 8, joinedAt: '2026-02-10' },
];

export const mockCustomers: Customer[] = [
  { id: 'c1', name: 'Sarah Johnson', email: 'sarah.j@email.com', phone: '+1 555-0101', address: '456 N Cahuenga Blvd, Los Angeles, CA 90038', totalOrders: 47, totalSpent: 1245.50, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c2', name: 'David Park', email: 'david.park@email.com', phone: '+1 555-0102', address: '1200 S Flower St, Los Angeles, CA 90015', totalOrders: 32, totalSpent: 876.25, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c3', name: 'Emily Davis', email: 'emily.davis@email.com', phone: '+1 555-0103', address: '9200 Sunset Blvd, West Hollywood, CA 90069', totalOrders: 89, totalSpent: 2341.00, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c4', name: 'Michael Brown', email: 'm.brown@email.com', phone: '+1 555-0104', address: '12015 E Imperial Hwy, Norwalk, CA 90650', totalOrders: 15, totalSpent: 412.75, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c5', name: 'Jessica Lee', email: 'jessica.lee@email.com', phone: '+1 555-0105', address: '400 S Spring St, Los Angeles, CA 90013', totalOrders: 63, totalSpent: 1789.50, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c6', name: 'Robert Taylor', email: 'robert.t@email.com', phone: '+1 555-0106', address: '3600 S Grand Ave, Los Angeles, CA 90007', totalOrders: 28, totalSpent: 723.00, lastOrderDate: '2026-06-26', status: 'active' },
  { id: 'c7', name: 'Amanda White', email: 'amanda.white@email.com', phone: '+1 555-0107', address: '1601 Wilshire Blvd, Santa Monica, CA 90403', totalOrders: 54, totalSpent: 1456.25, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c8', name: 'Chris Martin', email: 'chris.m@email.com', phone: '+1 555-0108', address: '1750 N Vermont Ave, Los Angeles, CA 90027', totalOrders: 12, totalSpent: 298.50, lastOrderDate: '2026-06-25', status: 'inactive' },
  { id: 'c9', name: 'Laura Garcia', email: 'laura.g@email.com', phone: '+1 555-0109', address: '7550 Melrose Ave, Los Angeles, CA 90046', totalOrders: 41, totalSpent: 1087.00, lastOrderDate: '2026-06-27', status: 'active' },
  { id: 'c10', name: 'Kevin Murphy', email: 'kevin.m@email.com', phone: '+1 555-0110', address: '4716 Lincoln Blvd, Marina Del Rey, CA 90292', totalOrders: 19, totalSpent: 534.75, lastOrderDate: '2026-06-26', status: 'active' },
];

export const mockInvoices: Invoice[] = [
  { id: 'inv1', invoiceNumber: 'INV-2026-001', vendorId: 'v1', vendorName: 'QuickMart SF', amount: 3240.00, tax: 291.60, total: 3531.60, status: 'paid', dueDate: '2026-06-30', paidDate: '2026-06-25', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 3240.00 }] },
  { id: 'inv2', invoiceNumber: 'INV-2026-002', vendorId: 'v2', vendorName: 'BurgerHub', amount: 2785.50, tax: 250.70, total: 3036.20, status: 'pending', dueDate: '2026-07-05', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 2785.50 }] },
  { id: 'inv3', invoiceNumber: 'INV-2026-003', vendorId: 'v3', vendorName: 'GreenLeaf Grocery', amount: 1543.20, tax: 138.89, total: 1682.09, status: 'paid', dueDate: '2026-06-28', paidDate: '2026-06-26', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 1543.20 }] },
  { id: 'inv4', invoiceNumber: 'INV-2026-004', vendorId: 'v4', vendorName: 'Sushi Palace', amount: 1201.80, tax: 108.16, total: 1309.96, status: 'overdue', dueDate: '2026-06-20', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 1201.80 }] },
  { id: 'inv5', invoiceNumber: 'INV-2026-005', vendorId: 'v5', vendorName: 'Pizza Roma', amount: 2135.40, tax: 192.19, total: 2327.59, status: 'pending', dueDate: '2026-07-10', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 2135.40 }] },
  { id: 'inv6', invoiceNumber: 'INV-2026-006', vendorId: 'v6', vendorName: 'Taco Fiesta', amount: 635.20, tax: 57.17, total: 692.37, status: 'cancelled', dueDate: '2026-06-25', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 635.20 }] },
  { id: 'inv7', invoiceNumber: 'INV-2026-007', vendorId: 'v7', vendorName: 'Pho Real', amount: 880.40, tax: 79.24, total: 959.64, status: 'paid', dueDate: '2026-06-27', paidDate: '2026-06-27', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 880.40 }] },
  { id: 'inv8', invoiceNumber: 'INV-2026-008', vendorId: 'v8', vendorName: 'Cafe Mocha', amount: 404.40, tax: 36.40, total: 440.80, status: 'overdue', dueDate: '2026-06-15', items: [{ description: 'Delivery services - June 2026', quantity: 1, unitPrice: 404.40 }] },
];

export const mockPayments: Payment[] = [
  { id: 'p1', transactionId: 'TXN-782341-001', type: 'incoming', amount: 24.50, method: 'card', status: 'completed', entityType: 'customer', entityName: 'Sarah Johnson', description: 'Delivery CGO-782341', createdAt: '2026-06-27T14:05:00Z' },
  { id: 'p2', transactionId: 'TXN-782342-001', type: 'incoming', amount: 18.75, method: 'wallet', status: 'completed', entityType: 'customer', entityName: 'David Park', description: 'Delivery CGO-782342', createdAt: '2026-06-27T15:05:00Z' },
  { id: 'p3', transactionId: 'TXN-782343-001', type: 'outgoing', amount: 12.60, method: 'bank_transfer', status: 'completed', entityType: 'driver', entityName: 'James Wilson', description: 'Driver payout - CGO-782343', createdAt: '2026-06-27T16:50:00Z' },
  { id: 'p4', transactionId: 'TXN-782344-001', type: 'incoming', amount: 31.25, method: 'card', status: 'pending', entityType: 'customer', entityName: 'Michael Brown', description: 'Delivery CGO-782344', createdAt: '2026-06-27T16:05:00Z' },
  { id: 'p5', transactionId: 'TXN-782345-001', type: 'incoming', amount: 56.00, method: 'card', status: 'completed', entityType: 'customer', entityName: 'Jessica Lee', description: 'Delivery CGO-782345', createdAt: '2026-06-27T15:35:00Z' },
  { id: 'p6', transactionId: 'TXN-782346-001', type: 'outgoing', amount: 8.50, method: 'bank_transfer', status: 'completed', entityType: 'driver', entityName: 'Anna Kowalski', description: 'Driver payout - CGO-782346', createdAt: '2026-06-27T16:35:00Z' },
  { id: 'p7', transactionId: 'TXN-782347-001', type: 'incoming', amount: 38.50, method: 'cash', status: 'completed', entityType: 'customer', entityName: 'Amanda White', description: 'Delivery CGO-782347', createdAt: '2026-06-27T15:55:00Z' },
  { id: 'p8', transactionId: 'TXN-782348-001', type: 'outgoing', amount: 11.00, method: 'bank_transfer', status: 'failed', entityType: 'driver', entityName: 'James Wilson', description: 'Driver payout - CGO-782348', createdAt: '2026-06-27T14:35:00Z' },
  { id: 'p9', transactionId: 'TXN-782349-001', type: 'incoming', amount: 45.75, method: 'card', status: 'pending', entityType: 'customer', entityName: 'Laura Garcia', description: 'Delivery CGO-782349', createdAt: '2026-06-27T17:05:00Z' },
  { id: 'p10', transactionId: 'TXN-782350-001', type: 'incoming', amount: 29.99, method: 'wallet', status: 'completed', entityType: 'customer', entityName: 'Kevin Murphy', description: 'Delivery CGO-782350', createdAt: '2026-06-27T15:10:00Z' },
];

export const mockNotifications: Notification[] = [
  { id: 'n1', title: 'New Delivery Request', message: 'A new delivery request from QuickMart SF has been received.', type: 'info', read: false, createdAt: '2026-06-27T17:00:00Z' },
  { id: 'n2', title: 'Driver Alert', message: 'Driver James Wilson reported a failed delivery (CGO-782348).', type: 'warning', read: false, createdAt: '2026-06-27T16:40:00Z' },
  { id: 'n3', title: 'Payment Received', message: 'Payment of $38.50 received from Amanda White.', type: 'success', read: true, createdAt: '2026-06-27T15:55:00Z' },
  { id: 'n4', title: 'Invoice Overdue', message: 'Invoice INV-2026-004 from Sushi Palace is now overdue.', type: 'error', read: false, createdAt: '2026-06-27T14:00:00Z' },
  { id: 'n5', title: 'New Customer', message: 'Laura Garcia just created an account and placed her first order.', type: 'info', read: true, createdAt: '2026-06-27T13:00:00Z' },
  { id: 'n6', title: 'High Priority Support', message: 'Support ticket #SUP-2026-042 has been escalated to urgent.', type: 'warning', read: false, createdAt: '2026-06-27T12:30:00Z' },
  { id: 'n7', title: 'Weekly Report Ready', message: 'Your weekly analytics report is now available for review.', type: 'info', read: true, createdAt: '2026-06-27T10:00:00Z' },
  { id: 'n8', title: 'System Maintenance', message: 'Scheduled maintenance will occur tonight at 2:00 AM PST.', type: 'warning', read: true, createdAt: '2026-06-27T09:00:00Z' },
];

export const mockSupportTickets: SupportTicket[] = [
  { id: 't1', ticketNumber: 'SUP-2026-042', subject: 'Delivery not received', description: 'Customer claims they never received their order CGO-782348. Driver marked delivered but customer disputes.', status: 'in_progress', priority: 'urgent', customerName: 'Chris Martin', assignedTo: 'Support Team A', createdAt: '2026-06-27T12:00:00Z', updatedAt: '2026-06-27T14:00:00Z' },
  { id: 't2', ticketNumber: 'SUP-2026-041', subject: 'Wrong item delivered', description: 'Customer received a different item than what was ordered from QuickMart SF. Requesting re-delivery.', status: 'open', priority: 'high', customerName: 'Sarah Johnson', assignedTo: undefined, createdAt: '2026-06-27T10:30:00Z', updatedAt: '2026-06-27T10:30:00Z' },
  { id: 't3', ticketNumber: 'SUP-2026-040', subject: 'App crash on checkout', description: 'The mobile app crashes when trying to complete payment on iOS 17. Reproducible every time.', status: 'in_progress', priority: 'medium', customerName: 'David Park', assignedTo: 'Dev Team', createdAt: '2026-06-27T09:00:00Z', updatedAt: '2026-06-27T11:00:00Z' },
  { id: 't4', ticketNumber: 'SUP-2026-039', subject: 'Driver rude behavior', description: 'Complaint about driver attitude during delivery of CGO-782343. Customer requests formal response.', status: 'resolved', priority: 'medium', customerName: 'Emily Davis', assignedTo: 'Support Team B', createdAt: '2026-06-26T16:00:00Z', updatedAt: '2026-06-27T08:00:00Z' },
  { id: 't5', ticketNumber: 'SUP-2026-038', subject: 'Refund request', description: 'Customer requesting refund for cancelled order. Payment of $31.25 needs to be returned.', status: 'closed', priority: 'low', customerName: 'Michael Brown', assignedTo: 'Billing Team', createdAt: '2026-06-26T14:00:00Z', updatedAt: '2026-06-26T18:00:00Z' },
  { id: 't6', ticketNumber: 'SUP-2026-037', subject: 'Vendor onboarding issue', description: 'New vendor unable to complete onboarding process. Account verification email not arriving.', status: 'open', priority: 'high', customerName: 'Taco Fiesta', assignedTo: undefined, createdAt: '2026-06-26T11:00:00Z', updatedAt: '2026-06-26T11:00:00Z' },
  { id: 't7', ticketNumber: 'SUP-2026-036', subject: 'Double charge on account', description: 'Customer was billed twice for order CGO-782341. Total overcharge of $24.50 confirmed by billing.', status: 'closed', priority: 'high', customerName: 'Jessica Lee', assignedTo: 'Billing Team', createdAt: '2026-06-25T15:00:00Z', updatedAt: '2026-06-26T09:00:00Z' },
  { id: 't8', ticketNumber: 'SUP-2026-035', subject: 'Driver no-show', description: 'Assigned driver never arrived for pickup at Sushi Palace. Order sat for 45 mins before reassignment.', status: 'closed', priority: 'medium', customerName: 'Amanda White', assignedTo: 'Support Team A', createdAt: '2026-06-25T12:30:00Z', updatedAt: '2026-06-25T17:00:00Z' },
  { id: 't9', ticketNumber: 'SUP-2026-034', subject: 'Tracking not updating', description: 'GPS tracking stuck on "Picked Up" for over 2 hours. Customer called multiple times for status.', status: 'closed', priority: 'low', customerName: 'Robert Taylor', assignedTo: 'Dev Team', createdAt: '2026-06-24T10:00:00Z', updatedAt: '2026-06-24T14:30:00Z' },
  { id: 't10', ticketNumber: 'SUP-2026-033', subject: 'Promo code not applied', description: 'Discount code SUMMER20 failed to apply at checkout. Customer charged full price of $56.00.', status: 'closed', priority: 'low', customerName: 'Kevin Murphy', assignedTo: 'Support Team B', createdAt: '2026-06-23T09:15:00Z', updatedAt: '2026-06-23T11:45:00Z' },
  { id: 't11', ticketNumber: 'SUP-2026-032', subject: 'Damaged package', description: 'Package arrived with visible damage. Contents (fragile electronics) appear broken. Customer requesting full refund.', status: 'closed', priority: 'high', customerName: 'Laura Garcia', assignedTo: 'Support Team A', createdAt: '2026-06-22T16:00:00Z', updatedAt: '2026-06-23T08:00:00Z' },
];

export const mockUserRoles: UserRole[] = [
  { id: 'r1', name: 'Super Admin', description: 'Full system access and control', permissions: ['all'], userCount: 2 },
  { id: 'r2', name: 'Operations Manager', description: 'Manage deliveries, drivers, and dispatch', permissions: ['deliveries:read', 'deliveries:write', 'drivers:read', 'drivers:write', 'dispatch:read', 'dispatch:write', 'vendors:read', 'customers:read', 'reports:read', 'analytics:read', 'support:read', 'support:write'], userCount: 5 },
  { id: 'r3', name: 'Dispatcher', description: 'Manage live dispatch and driver assignments', permissions: ['dispatch:read', 'dispatch:write', 'drivers:read', 'deliveries:read', 'deliveries:write'], userCount: 12 },
  { id: 'r4', name: 'Finance Manager', description: 'Manage invoices, payments, and financial reports', permissions: ['invoices:read', 'invoices:write', 'payments:read', 'payments:write', 'reports:read', 'analytics:read'], userCount: 3 },
  { id: 'r5', name: 'Support Agent', description: 'Handle customer support tickets', permissions: ['support:read', 'support:write', 'customers:read', 'deliveries:read'], userCount: 8 },
  { id: 'r6', name: 'Driver Manager', description: 'Manage driver fleet and performance', permissions: ['drivers:read', 'drivers:write', 'deliveries:read', 'analytics:read'], userCount: 4 },
  { id: 'r7', name: 'Vendor Manager', description: 'Manage vendor relationships and onboarding', permissions: ['vendors:read', 'vendors:write', 'invoices:read', 'reports:read'], userCount: 3 },
  { id: 'r8', name: 'Read Only', description: 'View-only access to dashboard and reports', permissions: ['deliveries:read', 'drivers:read', 'vendors:read', 'customers:read', 'reports:read', 'analytics:read'], userCount: 6 },
];

export const mockActivityFeed: ActivityFeedItem[] = [
  { id: 'a1', type: 'delivery', message: 'Delivery CGO-782350 is out for delivery by David Kim', timestamp: '2026-06-27T17:05:00Z' },
  { id: 'a2', type: 'payment', message: 'Payment of $45.75 received from Laura Garcia', timestamp: '2026-06-27T17:00:00Z' },
  { id: 'a3', type: 'alert', message: 'Driver James Wilson reported failed delivery CGO-782348', timestamp: '2026-06-27T16:40:00Z' },
  { id: 'a4', type: 'delivery', message: 'Delivery CGO-782345 picked up by Mike Chen from Sushi Palace', timestamp: '2026-06-27T15:35:00Z' },
  { id: 'a5', type: 'payment', message: 'Payment of $56.00 received from Jessica Lee', timestamp: '2026-06-27T15:30:00Z' },
  { id: 'a6', type: 'delivery', message: 'Delivery CGO-782347 delivered successfully by Lisa Wang', timestamp: '2026-06-27T15:50:00Z' },
  { id: 'a7', type: 'driver', message: 'Driver Sophia Martinez went offline', timestamp: '2026-06-27T15:00:00Z' },
  { id: 'a8', type: 'system', message: 'System health check passed - all services operational', timestamp: '2026-06-27T14:30:00Z' },
  { id: 'a9', type: 'delivery', message: 'New delivery request received from QuickMart SF', timestamp: '2026-06-27T14:00:00Z' },
  { id: 'a10', type: 'payment', message: 'Driver payout of $12.60 sent to James Wilson', timestamp: '2026-06-27T13:50:00Z' },
  { id: 'a11', type: 'alert', message: 'High CPU usage detected on dispatch server', timestamp: '2026-06-27T13:30:00Z' },
  { id: 'a12', type: 'delivery', message: 'Delivery CGO-782343 delivered successfully by James Wilson', timestamp: '2026-06-27T12:45:00Z' },
];

export const revenueData = [
  { name: 'Mon', revenue: 4200, deliveries: 120 },
  { name: 'Tue', revenue: 5300, deliveries: 145 },
  { name: 'Wed', revenue: 4800, deliveries: 132 },
  { name: 'Thu', revenue: 6100, deliveries: 168 },
  { name: 'Fri', revenue: 7200, deliveries: 195 },
  { name: 'Sat', revenue: 8900, deliveries: 240 },
  { name: 'Sun', revenue: 6500, deliveries: 180 },
];

export const weeklyRevenueData = [
  { name: 'Week 1', revenue: 28500, target: 30000 },
  { name: 'Week 2', revenue: 31200, target: 30000 },
  { name: 'Week 3', revenue: 29800, target: 30000 },
  { name: 'Week 4', revenue: 35600, target: 32000 },
];

export const deliveryStatusData = [
  { name: 'Delivered', value: 1247, color: '#3b82f6' },
  { name: 'In Transit', value: 342, color: '#60a5fa' },
  { name: 'Pending', value: 128, color: '#93c5fd' },
  { name: 'Failed', value: 23, color: '#ef4444' },
];

export const driverPerformanceData = [
  { name: 'Mike Chen', deliveries: 45, rating: 4.8 },
  { name: 'Lisa Wang', deliveries: 52, rating: 4.9 },
  { name: 'James Wilson', deliveries: 38, rating: 4.6 },
  { name: 'Anna Kowalski', deliveries: 41, rating: 4.7 },
  { name: 'David Kim', deliveries: 48, rating: 4.9 },
];

export const hourlyTrafficData = [
  { hour: '00:00', orders: 12, drivers: 8 },
  { hour: '02:00', orders: 5, drivers: 4 },
  { hour: '04:00', orders: 3, drivers: 3 },
  { hour: '06:00', orders: 18, drivers: 10 },
  { hour: '08:00', orders: 45, drivers: 22 },
  { hour: '10:00', orders: 62, drivers: 28 },
  { hour: '12:00', orders: 89, drivers: 35 },
  { hour: '14:00', orders: 76, drivers: 32 },
  { hour: '16:00', orders: 68, drivers: 30 },
  { hour: '18:00', orders: 95, drivers: 38 },
  { hour: '20:00', orders: 72, drivers: 28 },
  { hour: '22:00', orders: 34, drivers: 15 },
];

export interface DriverRequest {
  id: string;
  driverId: string;
  deliveryId: string;
  requestedAt: string;
  status: 'pending' | 'accepted' | 'rejected';
}

export const mockDriverRequests: DriverRequest[] = [
  { id: 'req1', driverId: 'drv2', deliveryId: 'd4', requestedAt: '2026-06-27T16:05:00Z', status: 'pending' },
  { id: 'req2', driverId: 'drv7', deliveryId: 'd9', requestedAt: '2026-06-27T17:02:00Z', status: 'pending' },
  { id: 'req3', driverId: 'drv5', deliveryId: 'd4', requestedAt: '2026-06-27T16:08:00Z', status: 'pending' },
];

import { openWarrantyCard } from "@/lib/warrantyCard";
import { VehicleServicesPicker } from "@/components/VehicleServicesPicker";
import { useMemo, useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  CheckCircle2,
  Car,
  User,
  MapPin,
  UploadCloud,
  PlusCircle,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { getPartsByBrandAndModel } from "@shared/vehicleData";
import { ScreenshotProtection } from "@/components/ScreenshotProtection";
import {
  getVehicleMasterBrands,
  getVehicleMasterModels,
  type VehicleMasterResponse,
} from "@/lib/vehicleMaster";
import { useAuth } from "@/lib/auth";

// States in India - predefined list
const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

// Referral sources
const REFERRAL_SOURCES = [
  "Facebook",
  "Instagram",
  "WhatsApp",
  "Google Search",
  "Friend/Family Referral",
  "Billboard/Hoarding",
  "Newspaper/Magazine",
  "Radio/TV",
  "Direct Visit",
  "Other",
];

// Customer form schema
const customerFormSchema = z
  .object({
    fullName: z.string().min(1, "Name is required"),
    mobileNumber: z.string().optional(),
    alternativeNumber: z.string().optional(),
    email: z.union([z.string().email("Invalid email address"), z.literal("")]),
    address: z.string().optional(),
    city: z.string().optional(),
    taluka: z.string().optional(),
    district: z.string().optional(),
    state: z.string().optional(),
    pinCode: z.string().optional(),
    referralSource: z.string().optional(),
    notes: z.string().optional(),
    customReferralSource: z.string().optional(),
    referralPersonName: z.string().optional(),
    // Requirement 1: OTP verification is optional, chosen per registration.
    otpRequired: z.boolean().default(false),
  })
  .refine(
    (data) => {
      if (data.referralSource === "Other" && !data.customReferralSource) {
        return false;
      }
      return true;
    },
    {
      message: "Please specify where you heard about us",
      path: ["customReferralSource"],
    },
  )
  .refine(
    (data) => {
      if (
        data.referralSource === "Friend/Family Referral" &&
        !data.referralPersonName
      ) {
        return false;
      }
      return true;
    },
    {
      message: "Please enter the name of the person who referred you",
      path: ["referralPersonName"],
    },
  )
  .refine(
    (data) => {
      const mobile = data.mobileNumber?.trim() || "";
      return !mobile || mobile.length >= 10;
    },
    {
      message: "Mobile number must be empty or contain at least 10 digits.",
      path: ["mobileNumber"],
    },
  );

// Warranty card schema
const warrantyCardSchema = z.object({
  partId: z.string(),
  partName: z.string(),
  fileData: z.string(),
});

// Selected part with quantity schema
const selectedPartSchema = z.object({
  partId: z.string(),
  quantity: z.number().min(1, "Quantity must be at least 1"),
});

// Vehicle form schema
const vehicleFormSchema = z
  .object({
    vehicleNumber: z.string().optional(),
    vehicleBrand: z.string().min(1, "Vehicle brand is required"),
    customBrand: z.string().optional(),
    vehicleModel: z.string().min(1, "Vehicle model is required"),
    customModel: z.string().optional(),
    variant: z.string().optional(),
    color: z.string().optional(),
    yearOfPurchase: z.string().optional(),
    vehiclePhoto: z.string().optional(),
    isNewVehicle: z.string().min(1, "Please select vehicle condition"),
    chassisNumber: z.string().optional(),
    services: z
      .array(z.object({ name: z.string(), charge: z.coerce.number().min(0) }))
      .default([]),
    selectedParts: z.array(selectedPartSchema).default([]),
    warrantyCards: z.array(warrantyCardSchema).default([]),
  })
  .refine(
    (data) => {
      if (data.isNewVehicle === "true" && !data.chassisNumber) {
        return false;
      }
      return true;
    },
    {
      message: "Chassis number is required for new vehicles",
      path: ["chassisNumber"],
    },
  )
  .refine(
    (data) => {
      if (data.isNewVehicle === "false" && !data.vehicleNumber) {
        return false;
      }
      return true;
    },
    {
      message: "Vehicle number is required for used vehicles",
      path: ["vehicleNumber"],
    },
  )
  .refine(
    (data) => {
      if (data.vehicleBrand === "Other" && !data.customBrand) {
        return false;
      }
      return true;
    },
    {
      message: "Please specify the brand name",
      path: ["customBrand"],
    },
  )
  .refine(
    (data) => {
      if (data.vehicleModel === "Other" && !data.customModel) {
        return false;
      }
      return true;
    },
    {
      message: "Please specify the model name",
      path: ["customModel"],
    },
  );

type CustomerFormData = z.infer<typeof customerFormSchema>;
type VehicleFormData = z.infer<typeof vehicleFormSchema>;

export default function CustomerRegistration() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [step, setStep] = useState<"customer" | "otp" | "vehicle" | "success">(
    "customer",
  );
  const [customerId, setCustomerId] = useState<string>("");
  const [otp, setOtp] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [customerData, setCustomerData] = useState<any>(null);
  const [vehicleData, setVehicleData] = useState<any>(null);
  const [registeredVehicles, setRegisteredVehicles] = useState<any[]>([]);
  const [selectedBrand, setSelectedBrand] = useState<string>("");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [availableParts, setAvailableParts] = useState<any[]>([]);
  const [partSearchTerm, setPartSearchTerm] = useState<string>("");
  const [isProductListExpanded, setIsProductListExpanded] =
    useState<boolean>(true);
  const canSeeMoney =
    user?.role === "Admin" || user?.role === "Sales Executive";
  const { data: servicePrices = [] } = useQuery<
    { _id: string; name: string; amount: number }[]
  >({ queryKey: ["/api/service-prices"] });
  const { data: vehicleMasterData } = useQuery<VehicleMasterResponse>({
    queryKey: ["/api/vehicle-master"],
  });
  const vehicleBrands = useMemo(
    () => getVehicleMasterBrands(vehicleMasterData),
    [vehicleMasterData],
  );
  const availableModels = useMemo(() => {
    if (!selectedBrand || selectedBrand === "Other") return [];
    return getVehicleMasterModels(vehicleBrands, selectedBrand).map(
      (model) => model.name,
    );
  }, [selectedBrand, vehicleBrands]);

  const customerForm = useForm<CustomerFormData>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      fullName: "",
      mobileNumber: "",
      alternativeNumber: "",
      email: "",
      address: "",
      city: "",
      taluka: "",
      district: "",
      state: "",
      pinCode: "",
      referralSource: "",
      customReferralSource: "",
      referralPersonName: "",
      otpRequired: false,
      notes: "",
    },
  });

  const vehicleForm = useForm<VehicleFormData>({
    resolver: zodResolver(vehicleFormSchema),
    defaultValues: {
      vehicleNumber: "",
      vehicleBrand: "",
      customBrand: "",
      vehicleModel: "",
      customModel: "",
      variant: "",
      color: "",
      yearOfPurchase: "",
      vehiclePhoto: "",
      isNewVehicle: "",
      chassisNumber: "",
      services: [],
      selectedParts: [],
      warrantyCards: [],
    },
  });

  // Watch custom model input for compatibility matching
  const customModelValue = vehicleForm.watch("customModel");
  const selectedModelLabel =
    selectedModel === "Other" ? customModelValue || "Other" : selectedModel;

  const normalizeText = (value: string = "") =>
    value.toString().trim().toLowerCase().replace(/\s+/g, " ");

  // Helper functions for managing part quantities
  const getPartQuantity = (partId: string): number => {
    const parts = vehicleForm.getValues("selectedParts") || [];
    const part = parts.find((p) => p.partId === partId);
    return part?.quantity || 0;
  };

  const updatePartQuantity = (partId: string, quantity: number) => {
    const currentParts = vehicleForm.getValues("selectedParts") || [];
    if (quantity <= 0) {
      // Remove part if quantity is 0 or less
      vehicleForm.setValue(
        "selectedParts",
        currentParts.filter((p) => p.partId !== partId),
      );
      removeWarrantyCard(partId);
    } else {
      const existingPartIndex = currentParts.findIndex(
        (p) => p.partId === partId,
      );
      if (existingPartIndex >= 0) {
        // Update existing part quantity
        const updatedParts = [...currentParts];
        updatedParts[existingPartIndex] = { partId, quantity };
        vehicleForm.setValue("selectedParts", updatedParts);
      } else {
        // Add new part
        vehicleForm.setValue("selectedParts", [
          ...currentParts,
          { partId, quantity },
        ]);
      }
    }
  };

  const incrementPartQuantity = (partId: string) => {
    const currentQuantity = getPartQuantity(partId);
    updatePartQuantity(partId, currentQuantity + 1);
  };

  const decrementPartQuantity = (partId: string) => {
    const currentQuantity = getPartQuantity(partId);
    updatePartQuantity(partId, currentQuantity - 1);
  };

  // Fetch compatible products based on selected vehicle brand and model
  const { data: compatibleProducts = [] } = useQuery<any[]>({
    queryKey: ["/api/products", selectedBrand, selectedModel, customModelValue],
    queryFn: async () => {
      if (!selectedBrand || !selectedModel) {
        return [];
      }

      const selectedModelLabel =
        selectedModel === "Other" ? customModelValue || "" : selectedModel;
      const normalizedBrand = normalizeText(selectedBrand);
      const normalizedModel = normalizeText(selectedModelLabel);
      const normalizedVehicleKey = normalizeText(
        `${selectedBrand} - ${selectedModelLabel}`,
      );

      const fallbackParts = getPartsByBrandAndModel(
        selectedBrand,
        selectedModelLabel,
      ).map((part) => ({
        _id: `catalog-${part.id}`,
        id: part.id,
        productName: part.name,
        category: part.category,
        price: part.price,
        stockQty: 0,
        isCatalogPart: true,
      }));

      let allProducts: any[] = [];
      try {
        const response = await fetch("/api/products", {
          credentials: "include",
        });
        if (response.ok) {
          const payload = await response.json();
          allProducts = Array.isArray(payload) ? payload : [];
        }
      } catch {
        allProducts = [];
      }

      const catalogProducts = allProducts
        .filter((product: any) => product.status !== "discontinued")
        .sort(
          (a: any, b: any) => Number(b.stockQty ?? 0) - Number(a.stockQty ?? 0),
        );

      const strictCompatibleProducts = catalogProducts.filter(
        (product: any) => {
          const compatibilityList = Array.isArray(product.modelCompatibility)
            ? product.modelCompatibility
            : [];

          const compatibilityMatch = compatibilityList.some(
            (compatRaw: string) => {
              const normalizedCompat = normalizeText(compatRaw || "");
              if (!normalizedCompat) return false;

              const isUniversal =
                normalizedCompat === "other" ||
                normalizedCompat === "all models" ||
                normalizedCompat === "all model" ||
                normalizedCompat === "all vehicles" ||
                normalizedCompat === "all cars";
              if (isUniversal) return true;

              const isBrandUniversal =
                normalizedCompat === `${normalizedBrand} - other`;
              const isAnyBrandOther = normalizedCompat.endsWith(" - other");
              if (isBrandUniversal || isAnyBrandOther) return true;

              if (normalizedCompat === normalizedVehicleKey) return true;

              return (
                normalizedCompat.includes(normalizedBrand) &&
                (normalizedModel
                  ? normalizedCompat.includes(normalizedModel)
                  : true)
              );
            },
          );

          const productBrand = normalizeText(product.brand || "");
          const productModel = normalizeText(product.model || "");
          const productCategory = normalizeText(product.category || "");

          const directBrandModelMatch =
            productBrand === normalizedBrand &&
            (!productModel ||
              productModel === normalizedModel ||
              productModel.includes(normalizedModel) ||
              normalizedModel.includes(productModel));

          const categoryMatch =
            productCategory.includes(normalizedBrand) &&
            (normalizedModel
              ? productCategory.includes(normalizedModel)
              : true);

          return compatibilityMatch || directBrandModelMatch || categoryMatch;
        },
      );

      if (strictCompatibleProducts.length > 0) {
        return strictCompatibleProducts;
      }

      const brandFallbackProducts = catalogProducts.filter((product: any) => {
        const productBrand = normalizeText(product.brand || "");
        const productCategory = normalizeText(product.category || "");
        return (
          productBrand === normalizedBrand ||
          productCategory.includes(normalizedBrand)
        );
      });

      if (brandFallbackProducts.length > 0) {
        return brandFallbackProducts;
      }

      return catalogProducts.length > 0 ? catalogProducts : fallbackParts;
    },
    enabled:
      !!selectedBrand &&
      !!selectedModel &&
      (selectedModel !== "Other" || !!customModelValue),
  });

  // Show only actual products from inventory - no fallback items
  useEffect(() => {
    if (selectedModel && (selectedModel !== "Other" || !!customModelValue)) {
      // Transform compatible products to match the part format
      const productParts = compatibleProducts.map((product: any) => ({
        id: product.isCatalogPart ? product.id : `product-${product._id}`,
        name: product.productName || product.name || "Unknown Product",
        category: product.category || product.brand || "Custom",
        brand: product.brand,
        model: product.model,
        barcode: product.barcode,
        isProduct: true,
        productId: product._id,
        price: product.sellingPrice ?? product.price,
        stockQty: product.stockQty,
      }));

      // Only show actual products from inventory
      setAvailableParts(productParts);
    }
  }, [selectedBrand, selectedModel, customModelValue, compatibleProducts]);

  // Register customer mutation
  const registerCustomer = useMutation({
    mutationFn: async (data: CustomerFormData) => {
      console.log("📱 CUSTOMER REGISTRATION - STARTING");
      console.log("================================");
      console.log("Customer Data:", data);
      console.log("================================\n");

      const response = await apiRequest("POST", "/api/registration/customers", {
        ...data,
      });
      const result = await response.json();

      console.log("📱 CUSTOMER REGISTRATION - RESPONSE");
      console.log("================================");
      console.log("Customer ID:", result.customerId);
      console.log("OTP (Dev Mode):", result.otp || "Not shown in production");
      console.log(
        "WhatsApp OTP Sent:",
        result.whatsappSent ? "✅ SUCCESS" : "❌ FAILED",
      );
      if (result.whatsappError) {
        console.error("WhatsApp Error:", result.whatsappError);
      }
      console.log("Response:", JSON.stringify(result, null, 2));
      console.log("================================\n");

      return result;
    },
    onSuccess: (data, variables) => {
      setCustomerId(data.customerId);
      if (data.skipOtp) {
        setCustomerData({
          fullName: variables.fullName,
          mobileNumber: variables.mobileNumber || "Not provided",
          email: variables.email,
          address: variables.address,
          referenceCode: data.referenceCode || "Pending",
        });
        setStep("vehicle");
        toast({
          title: "Customer saved",
          description:
            data.skipOtpReason === "staff_opted_out"
              ? "Registered without OTP verification, as selected."
              : "Customer registered without OTP verification.",
        });
        return;
      }
      if (data.otp) setOtp(data.otp); // For development
      setStep("otp");

      const description = data.whatsappSent
        ? "OTP sent to your WhatsApp"
        : data.whatsappError
          ? `OTP not sent via WhatsApp: ${data.whatsappError}`
          : "Please check your mobile for the OTP";

      toast({
        title: "OTP Sent",
        description,
        variant: data.whatsappSent ? "default" : "destructive",
      });
    },
    onError: (error: any) => {
      console.error("❌ CUSTOMER REGISTRATION FAILED");
      console.error("Error:", error);

      toast({
        title: "Registration Failed",
        description: error.message || "Failed to register customer",
        variant: "destructive",
      });
    },
  });

  // Verify OTP mutation
  const verifyOTP = useMutation({
    mutationFn: async ({
      customerId,
      otp,
    }: {
      customerId: string;
      otp: string;
    }) => {
      console.log("📱 OTP VERIFICATION - STARTING");
      console.log("================================");
      console.log("Customer ID:", customerId);
      console.log("OTP Entered:", otp);
      console.log("================================\n");

      const response = await apiRequest(
        "POST",
        "/api/registration/verify-otp",
        { customerId, otp },
      );
      const result = await response.json();

      console.log("📱 OTP VERIFICATION - RESPONSE");
      console.log("================================");
      console.log("Verification Success:", result.success ? "✅" : "❌");
      console.log("Customer Reference Code:", result.customer?.referenceCode);
      console.log("Response:", JSON.stringify(result, null, 2));
      console.log("================================\n");

      return result;
    },
    onSuccess: (data) => {
      setCustomerData(data.customer);
      setStep("vehicle");

      toast({
        title: "Verification Successful",
        description: "Now add your vehicle details",
      });
    },
    onError: (error: any) => {
      console.error("❌ OTP VERIFICATION FAILED");
      console.error("Error:", error);

      toast({
        title: "Verification Failed",
        description: error.message || "Invalid OTP",
        variant: "destructive",
      });
    },
  });

  // Register vehicle mutation
  const registerVehicle = useMutation({
    mutationFn: async (data: VehicleFormData) => {
      console.log("🚗 VEHICLE REGISTRATION - STARTING");
      console.log("================================");
      console.log("Vehicle Data:", data);
      console.log("================================\n");

      const response = await apiRequest("POST", "/api/registration/vehicles", {
        ...data,
        customerId,
        vehicleNumber: data.vehicleNumber || undefined,
        customBrand:
          data.vehicleBrand === "Other" ? data.customBrand : undefined,
        customModel:
          data.vehicleModel === "Other" ? data.customModel : undefined,
        vehicleBrand:
          data.vehicleBrand === "Other"
            ? data.customBrand || "Other"
            : data.vehicleBrand,
        vehicleModel:
          data.vehicleModel === "Other"
            ? data.customModel || "Other"
            : data.vehicleModel,
        variant: data.variant?.trim() || undefined,
        color: data.color?.trim() || undefined,
        yearOfPurchase: data.yearOfPurchase
          ? parseInt(data.yearOfPurchase)
          : undefined,
        isNewVehicle: data.isNewVehicle === "true",
        chassisNumber:
          data.isNewVehicle === "true" ? data.chassisNumber : undefined,
        services: data.services || [],
        selectedParts: data.selectedParts || [],
        warrantyCards: data.warrantyCards || [],
      });
      const result = await response.json();

      console.log("🚗 VEHICLE REGISTRATION - RESPONSE");
      console.log("================================");
      console.log("Vehicle ID:", result.vehicle?.vehicleId);
      console.log("Customer Reference Code:", result.customer?.referenceCode);
      console.log("Response:", JSON.stringify(result, null, 2));
      console.log("================================\n");

      return result;
    },
    onSuccess: (data) => {
      setRegisteredVehicles((prev) => [...prev, data.vehicle]);
      setVehicleData(data.vehicle);
      setCustomerData(data.customer);

      // Invalidate vehicles cache for search functionality
      queryClient.invalidateQueries({
        queryKey: ["/api/registration/vehicles"],
      });

      toast({
        title: "Vehicle Added!",
        description: `Vehicle registered successfully. Total vehicles: ${registeredVehicles.length + 1}. Click "Complete Registration" when done adding vehicles.`,
      });
      // Reset vehicle form for next vehicle
      vehicleForm.reset({
        vehicleNumber: "",
        vehicleBrand: "",
        customBrand: "",
        vehicleModel: "",
        customModel: "",
        variant: "",
        color: "",
        yearOfPurchase: "",
        vehiclePhoto: "",
        isNewVehicle: "",
        chassisNumber: "",
        selectedParts: [],
        warrantyCards: [],
      });
      setSelectedBrand("");
      setSelectedModel("");
      setAvailableParts([]);
    },
    onError: (error: any) => {
      toast({
        title: "Vehicle Registration Failed",
        description: error.message || "Failed to register vehicle",
        variant: "destructive",
      });
    },
  });

  // Complete registration mutation - sends welcome message
  const completeRegistration = useMutation({
    mutationFn: async () => {
      console.log("✅ COMPLETING REGISTRATION - STARTING");
      console.log("================================");
      console.log("Customer ID:", customerId);
      console.log("================================\n");

      const response = await apiRequest("POST", "/api/registration/complete", {
        customerId,
      });

      if (!response.ok) {
        console.error("❌ FAILED TO COMPLETE REGISTRATION");
        console.error("Status:", response.status);
        console.error("================================\n");
        throw new Error("Failed to complete registration. Please try again.");
      }

      const result = await response.json();

      console.log("✅ COMPLETING REGISTRATION - RESPONSE");
      console.log("================================");
      console.log(
        "WhatsApp Welcome Sent:",
        result.whatsappSent ? "✅ SUCCESS" : "❌ FAILED",
      );
      if (result.whatsappError) {
        console.error("WhatsApp Welcome Error:", result.whatsappError);
      }
      console.log("Response:", JSON.stringify(result, null, 2));
      console.log("================================\n");

      // Fetch complete customer data
      const customerResponse = await apiRequest(
        "GET",
        `/api/registration/customers/${customerId}`,
      );

      if (!customerResponse.ok) {
        console.error("❌ FAILED TO FETCH CUSTOMER DATA");
        console.error("Status:", customerResponse.status);
        console.error("================================\n");
        throw new Error(
          "Failed to fetch complete customer data. Please refresh the page to view your details.",
        );
      }

      const customerFullData = await customerResponse.json();

      console.log("📊 FETCHED COMPLETE CUSTOMER DATA");
      console.log("Customer:", customerFullData.customer);
      console.log("Vehicles:", customerFullData.vehicles);
      console.log("================================\n");

      return { ...result, ...customerFullData };
    },
    onSuccess: (data) => {
      // Update customer data with complete information
      if (data.customer) {
        setCustomerData(data.customer);
        // Set the last registered vehicle as vehicleData for display
        if (data.vehicles && data.vehicles.length > 0) {
          setVehicleData(data.vehicles[data.vehicles.length - 1]);
        }
      }

      setStep("success");

      const description = data.whatsappSent
        ? `WhatsApp welcome message sent with your Customer ID!`
        : data.whatsappError
          ? `Registration complete! (WhatsApp message failed: ${data.whatsappError})`
          : "Registration complete!";

      toast({
        title: "Registration Successful!",
        description,
        variant: data.whatsappSent ? "default" : "destructive",
      });
    },
    onError: (error: any) => {
      console.error("❌ COMPLETE REGISTRATION FAILED");
      console.error("Error:", error);

      toast({
        title: "Failed to Complete",
        description: error.message || "Failed to complete registration",
        variant: "destructive",
      });
    },
  });

  const onCustomerSubmit = (data: CustomerFormData) => {
    registerCustomer.mutate(data);
  };

  const onOTPSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyOTP.mutate({ customerId, otp: otpInput });
  };

  const onVehicleSubmit = (data: VehicleFormData) => {
    registerVehicle.mutate(data);
  };

  const compressImage = (
    file: File,
    maxSizeMB: number = 2,
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;

          const maxWidth = 1920;
          const maxHeight = 1920;

          if (width > maxWidth || height > maxHeight) {
            if (width > height) {
              height = (height / width) * maxWidth;
              width = maxWidth;
            } else {
              width = (width / height) * maxHeight;
              height = maxHeight;
            }
          }

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Failed to get canvas context"));
            return;
          }

          ctx.drawImage(img, 0, 0, width, height);

          let quality = 0.9;
          let compressedDataUrl = canvas.toDataURL("image/jpeg", quality);

          const targetSizeBytes = maxSizeMB * 1024 * 1024;
          while (
            compressedDataUrl.length * 0.75 > targetSizeBytes &&
            quality > 0.1
          ) {
            quality -= 0.1;
            compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
          }

          resolve(compressedDataUrl);
        };
        img.onerror = () => reject(new Error("Failed to load image"));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        if (!file.type.startsWith("image/")) {
          toast({
            title: "Invalid File",
            description: "Please upload an image file",
            variant: "destructive",
          });
          return;
        }

        toast({
          title: "Processing Image",
          description: "Compressing and optimizing your image...",
        });

        const compressedImage = await compressImage(file, 2);
        vehicleForm.setValue("vehiclePhoto", compressedImage);

        toast({
          title: "Image Uploaded",
          description: "Vehicle photo has been uploaded successfully",
        });
      } catch (error) {
        console.error("Image compression error:", error);
        toast({
          title: "Upload Failed",
          description: "Failed to process image. Please try a different image.",
          variant: "destructive",
        });
      }
    }
  };

  const handleWarrantyCardUpload =
    (partId: string, partName: string) =>
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        try {
          let fileData: string;
          const fileType = file.type.includes("pdf") ? "PDF" : "Image";

          toast({
            title: "Processing File",
            description: `Processing ${fileType.toLowerCase()} for ${partName}...`,
          });

          if (file.type.startsWith("image/")) {
            fileData = await compressImage(file, 5);
          } else if (file.type === "application/pdf") {
            const reader = new FileReader();
            fileData = await new Promise((resolve, reject) => {
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = () => reject(new Error("Failed to read PDF"));
              reader.readAsDataURL(file);
            });
          } else {
            toast({
              title: "Invalid File",
              description: "Please upload an image or PDF file",
              variant: "destructive",
            });
            return;
          }

          const currentWarrantyCards =
            vehicleForm.getValues("warrantyCards") || [];
          const existingIndex = currentWarrantyCards.findIndex(
            (wc) => wc.partId === partId,
          );

          if (existingIndex >= 0) {
            const updatedCards = [...currentWarrantyCards];
            updatedCards[existingIndex] = { partId, partName, fileData };
            vehicleForm.setValue("warrantyCards", updatedCards);
          } else {
            vehicleForm.setValue("warrantyCards", [
              ...currentWarrantyCards,
              { partId, partName, fileData },
            ]);
          }

          toast({
            title: "Warranty Card Uploaded",
            description: `${fileType} warranty card for ${partName} has been uploaded successfully.`,
          });
        } catch (error) {
          console.error("Warranty card upload error:", error);
          toast({
            title: "Upload Failed",
            description: "Failed to process warranty card. Please try again.",
            variant: "destructive",
          });
        }
      }
    };

  const removeWarrantyCard = (partId: string) => {
    const currentWarrantyCards = vehicleForm.getValues("warrantyCards") || [];
    const updatedCards = currentWarrantyCards.filter(
      (wc) => wc.partId !== partId,
    );
    vehicleForm.setValue("warrantyCards", updatedCards);
  };

  // Step configuration for progress bar
  const steps = [
    { id: "customer", label: "Step 1", title: "Customer Info" },
    { id: "otp", label: "Step 2", title: "OTP Verification" },
    { id: "vehicle", label: "Step 3", title: "Vehicle Details" },
  ];

  const getCurrentStepIndex = () => {
    if (step === "success") return 3;
    return steps.findIndex((s) => s.id === step);
  };

  const currentStepIndex = getCurrentStepIndex();
  const progressPercentage =
    step === "success" ? 100 : ((currentStepIndex + 1) / steps.length) * 100;

  return (
    <ScreenshotProtection enabled={step !== "success"}>
      <div>
        <div className="max-w-4xl mx-auto">
          <div className="mb-6 text-center">
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              Customer Registration
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Register your vehicle with us for exclusive services and offers
            </p>
          </div>

          {/* Progress Bar - Only show if not on success page */}
          {step !== "success" && (
            <div className="mb-8" data-testid="progress-bar-container">
              {/* Step Labels */}
              <div className="flex justify-between mb-3">
                {steps.map((s, index) => (
                  <div key={s.id} className="flex flex-col items-center flex-1">
                    <div
                      className={`text-xs sm:text-sm font-semibold mb-1 ${
                        index <= currentStepIndex
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-gray-400 dark:text-gray-500"
                      }`}
                      data-testid={`step-label-${index + 1}`}
                    >
                      {s.label}
                    </div>
                    <div
                      className={`text-xs ${
                        index <= currentStepIndex
                          ? "text-gray-700 dark:text-gray-300"
                          : "text-gray-400 dark:text-gray-500"
                      }`}
                    >
                      {s.title}
                    </div>
                  </div>
                ))}
              </div>

              {/* Progress Bar */}
              <div className="relative">
                {/* Background bar */}
                <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                  {/* Filled portion */}
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-blue-600 dark:from-blue-600 dark:to-blue-700 transition-all duration-500 ease-in-out"
                    style={{ width: `${progressPercentage}%` }}
                    data-testid="progress-bar-fill"
                  />
                </div>

                {/* Step circles */}
                <div className="absolute top-1/2 -translate-y-1/2 w-full flex justify-between px-1">
                  {steps.map((s, index) => (
                    <div
                      key={s.id}
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center transition-all duration-300 ${
                        index <= currentStepIndex
                          ? "bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500"
                          : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600"
                      }`}
                      data-testid={`step-circle-${index + 1}`}
                    >
                      {index < currentStepIndex && (
                        <CheckCircle2 className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
                      )}
                      {index === currentStepIndex && (
                        <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-white" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step 1: Customer Information */}
          {step === "customer" && (
            <Card data-testid="card-customer-form">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <User className="w-6 h-6" />
                  <CardTitle>Customer Information</CardTitle>
                </div>
                <CardDescription>
                  Please provide your personal details
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...customerForm}>
                  <form
                    onSubmit={customerForm.handleSubmit(onCustomerSubmit)}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={customerForm.control}
                        name="fullName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Full Name *</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="Enter your full name"
                                data-testid="input-full-name"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="mobileNumber"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Mobile Number (Optional)</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="10-digit mobile number"
                                data-testid="input-mobile"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="otpRequired"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel>OTP Verification</FormLabel>
                            <div className="flex flex-wrap items-center gap-4 pt-2 rounded-md border p-3">
                              <div className="flex items-center gap-2">
                                <Checkbox
                                  checked={field.value}
                                  onCheckedChange={(checked) =>
                                    field.onChange(Boolean(checked))
                                  }
                                  data-testid="checkbox-otp-required"
                                />
                                <span className="text-sm font-medium">
                                  {field.value
                                    ? "Yes — verify with OTP"
                                    : "No — continue without OTP"}
                                </span>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {field.value
                                  ? "An OTP will be sent to the customer's WhatsApp before the registration completes."
                                  : "The customer is registered immediately. No OTP is sent."}
                              </span>
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="alternativeNumber"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Alternative Number (Optional)</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="10-digit mobile number (Optional)"
                                data-testid="input-alt-mobile"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Email Address</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                type="email"
                                placeholder="your@email.com (optional)"
                                data-testid="input-email"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="referralSource"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>How did you hear about us?</FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              defaultValue={field.value}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-referral-source">
                                  <SelectValue placeholder="Select referral source" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {REFERRAL_SOURCES.map((source) => (
                                  <SelectItem key={source} value={source}>
                                    {source}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {customerForm.watch("referralSource") === "Other" && (
                        <FormField
                          control={customerForm.control}
                          name="customReferralSource"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Please specify *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder="Where did you hear about us?"
                                  data-testid="input-custom-referral"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      {customerForm.watch("referralSource") ===
                        "Friend/Family Referral" && (
                        <FormField
                          control={customerForm.control}
                          name="referralPersonName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Name of the person *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder="Enter the person's name"
                                  data-testid="input-referral-person-name"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}
                    </div>

                    <FormField
                      control={customerForm.control}
                      name="address"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Address</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Street address (optional)"
                              data-testid="input-address"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={customerForm.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Customer Inquiry</FormLabel>
                          <FormControl>
                            <Textarea
                              {...field}
                              placeholder="Add customer inquiry (optional)"
                              rows={3}
                              data-testid="input-customer-notes"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <FormField
                        control={customerForm.control}
                        name="city"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>City/Village</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="City name (optional)"
                                data-testid="input-city"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="taluka"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Taluka</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="Taluka name (optional)"
                                data-testid="input-taluka"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="district"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>District</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="District name (optional)"
                                data-testid="input-district"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={customerForm.control}
                        name="state"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>State</FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              defaultValue={field.value}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-state">
                                  <SelectValue placeholder="Select state (optional)" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {INDIAN_STATES.map((state) => (
                                  <SelectItem key={state} value={state}>
                                    {state}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={customerForm.control}
                        name="pinCode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Pin Code</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="6-digit pin code (optional)"
                                data-testid="input-pincode"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={registerCustomer.isPending}
                      data-testid="button-submit-customer"
                    >
                      {registerCustomer.isPending
                        ? "Submitting..."
                        : "Submit & Verify"}
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </Card>
          )}

          {/* Step 2: OTP Verification */}
          {step === "otp" && (
            <Card data-testid="card-otp-verification">
              <CardHeader>
                <CardTitle>OTP Verification</CardTitle>
                <CardDescription>
                  Enter the 6-digit OTP sent to your mobile
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onOTPSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Enter OTP *
                    </label>
                    <Input
                      type="text"
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      placeholder="Enter 6-digit OTP"
                      className="text-center text-2xl tracking-widest"
                      data-testid="input-otp"
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={verifyOTP.isPending || otpInput.length !== 6}
                    data-testid="button-verify-otp"
                  >
                    {verifyOTP.isPending ? "Verifying..." : "Verify OTP"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Step 3: Vehicle Information */}
          {step === "vehicle" && (
            <Card data-testid="card-vehicle-form">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Car className="w-6 h-6" />
                  <CardTitle>Vehicle Information</CardTitle>
                </div>
                <CardDescription>
                  {registeredVehicles.length > 0
                    ? `You have added ${registeredVehicles.length} vehicle${registeredVehicles.length > 1 ? "s" : ""}. Add another vehicle or complete registration.`
                    : "Add your vehicle details. You can add multiple vehicles."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Form {...vehicleForm}>
                  <form
                    onSubmit={vehicleForm.handleSubmit(onVehicleSubmit)}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={vehicleForm.control}
                        name="isNewVehicle"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Vehicle Condition *</FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              defaultValue={field.value}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-vehicle-condition">
                                  <SelectValue placeholder="Select condition" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="true">
                                  New Vehicle
                                </SelectItem>
                                <SelectItem value="false">
                                  Used Vehicle
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {vehicleForm.watch("isNewVehicle") === "false" && (
                        <FormField
                          control={vehicleForm.control}
                          name="vehicleNumber"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Vehicle Number *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder="MH12AB1234"
                                  className="uppercase"
                                  data-testid="input-vehicle-number"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      <FormField
                        control={vehicleForm.control}
                        name="vehicleBrand"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Vehicle Brand *</FormLabel>
                            <Select
                              onValueChange={(value) => {
                                field.onChange(value);
                                setSelectedBrand(value);
                                vehicleForm.setValue(
                                  "vehicleModel",
                                  value === "Other" ? "Other" : "",
                                );
                                vehicleForm.setValue("selectedParts", []);
                                setSelectedModel(
                                  value === "Other" ? "Other" : "",
                                );
                                setAvailableParts([]);
                              }}
                              defaultValue={field.value}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-vehicle-brand">
                                  <SelectValue placeholder="Select brand" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {vehicleBrands.map((brand) => (
                                  <SelectItem key={brand.id} value={brand.name}>
                                    {brand.name}
                                  </SelectItem>
                                ))}
                                <SelectItem value="Other">Other</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {vehicleForm.watch("vehicleBrand") === "Other" && (
                        <FormField
                          control={vehicleForm.control}
                          name="customBrand"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Specify Brand Name *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder="Enter brand name"
                                  data-testid="input-custom-brand"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      <FormField
                        control={vehicleForm.control}
                        name="vehicleModel"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Vehicle Model *</FormLabel>
                            <Select
                              onValueChange={(value) => {
                                field.onChange(value);
                                setSelectedModel(value);
                              }}
                              value={field.value}
                              disabled={!selectedBrand}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-vehicle-model">
                                  <SelectValue
                                    placeholder={
                                      selectedBrand
                                        ? "Select model"
                                        : "Select brand first"
                                    }
                                  />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {availableModels.map((model) => (
                                  <SelectItem key={model} value={model}>
                                    {model}
                                  </SelectItem>
                                ))}
                                <SelectItem value="Other">Other</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {vehicleForm.watch("vehicleModel") === "Other" && (
                        <FormField
                          control={vehicleForm.control}
                          name="customModel"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Specify Model Name *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  placeholder="Enter model name"
                                  data-testid="input-custom-model"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      <FormField
                        control={vehicleForm.control}
                        name="variant"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Variant</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="ZX, Sports, Top Diesel"
                                data-testid="input-variant"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={vehicleForm.control}
                        name="color"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Color</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="Matte Black, Wine Red"
                                data-testid="input-color"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={vehicleForm.control}
                        name="yearOfPurchase"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Year of Purchase</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="2023"
                                type="number"
                                data-testid="input-year"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    {vehicleForm.watch("isNewVehicle") === "true" && (
                      <FormField
                        control={vehicleForm.control}
                        name="chassisNumber"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Chassis Number *</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder="Enter chassis number"
                                className="uppercase"
                                data-testid="input-chassis-number"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {(user?.role === "Admin" ||
                      user?.role === "Sales Executive") && (
                      <FormItem>
                        <FormLabel>
                          Ledger / Services (custom price per customer)
                        </FormLabel>
                        <VehicleServicesPicker
                          value={vehicleForm.watch("services")}
                          onChange={(rows) =>
                            vehicleForm.setValue("services", rows)
                          }
                        />
                      </FormItem>
                    )}

                    {selectedModel &&
                      (selectedModel !== "Other" || !!customModelValue) && (
                        <FormField
                          control={vehicleForm.control}
                          name="selectedParts"
                          render={() => (
                            <FormItem>
                              <div className="mb-4">
                                <FormLabel className="text-base">
                                  Parts Needed for Service/Replacement
                                </FormLabel>
                                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                                  Select parts and quantities needed for this
                                  vehicle
                                </p>
                              </div>

                              {availableParts.length === 0 ? (
                                <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30">
                                  <CardContent className="p-6 text-center">
                                    <p className="text-sm text-amber-900 dark:text-amber-100 font-medium">
                                      No compatible products available for this
                                      vehicle model
                                    </p>
                                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">
                                      Please check your inventory or mark
                                      products as compatible with{" "}
                                      {selectedBrand} - {selectedModelLabel}
                                    </p>
                                  </CardContent>
                                </Card>
                              ) : (
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                  {/* Products Grid - Left Side */}
                                  <div className="lg:col-span-2">
                                    {/* Search Bar and Toggle */}
                                    <div className="mb-3 space-y-2">
                                      <div className="relative">
                                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                        <Input
                                          type="text"
                                          placeholder="Search parts by name, brand or category..."
                                          value={partSearchTerm}
                                          onChange={(e) =>
                                            setPartSearchTerm(e.target.value)
                                          }
                                          className="pl-10"
                                          data-testid="input-search-parts"
                                        />
                                      </div>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          setIsProductListExpanded(
                                            !isProductListExpanded,
                                          )
                                        }
                                        className="w-full gap-2"
                                        data-testid="button-toggle-product-list"
                                      >
                                        {isProductListExpanded ? (
                                          <>
                                            <ChevronUp className="w-4 h-4" />
                                            Hide All Products
                                          </>
                                        ) : (
                                          <>
                                            <ChevronDown className="w-4 h-4" />
                                            Show All Products
                                          </>
                                        )}
                                      </Button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 max-h-[500px] overflow-y-auto border rounded-lg p-3 bg-muted/20">
                                      {availableParts
                                        .filter((part) => {
                                          const searchLower = partSearchTerm
                                            .trim()
                                            .toLowerCase();
                                          if (!searchLower)
                                            return isProductListExpanded;
                                          return [
                                            part.name,
                                            part.brand,
                                            part.model,
                                            part.category,
                                          ].some((field) =>
                                            String(field ?? "")
                                              .toLowerCase()
                                              .includes(searchLower),
                                          );
                                        })
                                        .map((part) => {
                                          const quantity = getPartQuantity(
                                            part.id,
                                          );

                                          return (
                                            <Card
                                              key={part.id}
                                              className="hover-elevate"
                                            >
                                              <CardContent className="p-3">
                                                <div className="flex flex-col gap-2">
                                                  <div className="flex-1">
                                                    <p className="text-sm font-medium line-clamp-2">
                                                      {part.name}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                      {[
                                                        part.brand,
                                                        part.model,
                                                        part.category,
                                                      ]
                                                        .filter(Boolean)
                                                        .join(" • ") ||
                                                        "Uncategorized"}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground mt-1">
                                                      Stock:{" "}
                                                      {Number(
                                                        part.stockQty || 0,
                                                      )}
                                                      {canSeeMoney &&
                                                      part.price !== undefined
                                                        ? ` • ₹${Number(part.price || 0).toLocaleString("en-IN")}`
                                                        : ""}
                                                    </p>
                                                  </div>
                                                  {quantity === 0 ? (
                                                    <Button
                                                      type="button"
                                                      size="sm"
                                                      variant="outline"
                                                      className="w-full"
                                                      onClick={() =>
                                                        updatePartQuantity(
                                                          part.id,
                                                          1,
                                                        )
                                                      }
                                                      data-testid={`button-add-${part.id}`}
                                                    >
                                                      Add
                                                    </Button>
                                                  ) : (
                                                    <div className="flex items-center gap-1 border rounded-md">
                                                      <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7"
                                                        onClick={() =>
                                                          decrementPartQuantity(
                                                            part.id,
                                                          )
                                                        }
                                                        data-testid={`button-decrement-${part.id}`}
                                                      >
                                                        -
                                                      </Button>
                                                      <span
                                                        className="flex-1 text-center text-sm font-semibold"
                                                        data-testid={`quantity-${part.id}`}
                                                      >
                                                        {quantity}
                                                      </span>
                                                      <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7"
                                                        onClick={() =>
                                                          incrementPartQuantity(
                                                            part.id,
                                                          )
                                                        }
                                                        data-testid={`button-increment-${part.id}`}
                                                      >
                                                        +
                                                      </Button>
                                                    </div>
                                                  )}
                                                </div>
                                              </CardContent>
                                            </Card>
                                          );
                                        })}
                                    </div>
                                  </div>

                                  {/* Cart - Right Side */}
                                  <div className="lg:col-span-1">
                                    <Card className="sticky top-4">
                                      <CardHeader className="pb-3">
                                        <CardTitle className="text-base flex items-center gap-2">
                                          <span>Selected Parts</span>
                                          <span className="text-sm font-normal text-muted-foreground">
                                            (
                                            {vehicleForm.watch("selectedParts")
                                              ?.length || 0}
                                            )
                                          </span>
                                        </CardTitle>
                                      </CardHeader>
                                      <CardContent className="p-3">
                                        <div className="max-h-[400px] overflow-y-auto space-y-2">
                                          {vehicleForm.watch("selectedParts")
                                            ?.length > 0 ? (
                                            vehicleForm
                                              .watch("selectedParts")
                                              .map((selectedPart) => {
                                                const part =
                                                  availableParts.find(
                                                    (p) =>
                                                      p.id ===
                                                      selectedPart.partId,
                                                  );
                                                if (!part) return null;

                                                return (
                                                  <div
                                                    key={selectedPart.partId}
                                                    className="flex items-center gap-2 p-2 border rounded-md bg-background"
                                                  >
                                                    <div className="flex-1 min-w-0">
                                                      <p className="text-sm font-medium truncate">
                                                        {part.name}
                                                      </p>
                                                      <p className="text-xs text-muted-foreground">
                                                        {part.category}
                                                      </p>
                                                    </div>
                                                    <div className="flex items-center gap-1 border rounded-md flex-shrink-0">
                                                      <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-6 w-6"
                                                        onClick={() =>
                                                          decrementPartQuantity(
                                                            selectedPart.partId,
                                                          )
                                                        }
                                                        data-testid={`button-cart-decrement-${selectedPart.partId}`}
                                                      >
                                                        -
                                                      </Button>
                                                      <span
                                                        className="text-xs font-semibold px-1"
                                                        data-testid={`cart-quantity-${selectedPart.partId}`}
                                                      >
                                                        {selectedPart.quantity}
                                                      </span>
                                                      <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-6 w-6"
                                                        onClick={() =>
                                                          incrementPartQuantity(
                                                            selectedPart.partId,
                                                          )
                                                        }
                                                        data-testid={`button-cart-increment-${selectedPart.partId}`}
                                                      >
                                                        +
                                                      </Button>
                                                    </div>
                                                  </div>
                                                );
                                              })
                                          ) : (
                                            <div className="text-center py-8 text-muted-foreground">
                                              <p className="text-sm">
                                                No parts selected
                                              </p>
                                              <p className="text-xs mt-1">
                                                Add parts from the left
                                              </p>
                                            </div>
                                          )}
                                        </div>
                                      </CardContent>
                                    </Card>
                                  </div>
                                </div>
                              )}
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                    <Card className="border-2 border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50 hover-elevate">
                      <CardHeader className="pb-4">
                        <div className="flex items-center gap-2">
                          <UploadCloud className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          <CardTitle className="text-lg text-emerald-900 dark:text-emerald-100">
                            Upload Vehicle Photo (optional)
                          </CardTitle>
                        </div>
                        <CardDescription className="text-emerald-700 dark:text-emerald-300">
                          Add a photo of the vehicle for our records. Skip it if
                          the customer came without the vehicle.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="pb-10">
                        <FormField
                          control={vehicleForm.control}
                          name="vehiclePhoto"
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <div className="w-full py-1">
                                  <Input
                                    type="file"
                                    accept="image/*"
                                    onChange={handlePhotoUpload}
                                    className="w-full cursor-pointer file:mr-2 file:py-2 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 dark:file:bg-emerald-700 dark:hover:file:bg-emerald-600 h-auto min-h-[2.75rem]"
                                    data-testid="input-vehicle-photo"
                                  />
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </CardContent>
                    </Card>

                    {vehicleForm.watch("warrantyCards")?.length > 0 && (
                      <div className="border rounded-lg p-4 bg-muted/20">
                        <h3 className="text-sm font-semibold mb-3">
                          Uploaded Warranty Cards (
                          {vehicleForm.watch("warrantyCards").length})
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {vehicleForm.watch("warrantyCards").map((wc) => (
                            <div
                              key={wc.partId}
                              className="flex items-center justify-between p-2 bg-white dark:bg-gray-800 rounded border"
                              data-testid={`warranty-card-${wc.partId}`}
                            >
                              <div className="flex items-center gap-2">
                                <div className="w-10 h-10 bg-green-100 dark:bg-green-900 rounded flex items-center justify-center">
                                  <span className="text-green-600 dark:text-green-400 text-xs">
                                    ✓
                                  </span>
                                </div>
                                <div>
                                  <p className="text-sm font-medium">
                                    {wc.partName}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    Warranty card uploaded
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => openWarrantyCard(wc.fileData)}
                                  className="text-xs text-primary hover:underline"
                                  data-testid={`button-view-warranty-${wc.partId}`}
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openWarrantyCard(wc.fileData, true)
                                  }
                                  className="text-xs text-primary hover:underline"
                                  data-testid={`button-print-warranty-${wc.partId}`}
                                >
                                  Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeWarrantyCard(wc.partId)}
                                  className="text-xs text-red-600 dark:text-red-400 hover:underline"
                                  data-testid={`button-remove-warranty-display-${wc.partId}`}
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-3">
                      <Button
                        type="submit"
                        size="lg"
                        className="w-full text-lg"
                        disabled={registerVehicle.isPending}
                        data-testid="button-submit-vehicle"
                      >
                        <PlusCircle className="w-5 h-5 mr-2" />
                        {registerVehicle.isPending
                          ? "Adding Vehicle..."
                          : registeredVehicles.length > 0
                            ? "Add Another Vehicle"
                            : "Add Vehicle"}
                      </Button>
                      {registeredVehicles.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full"
                          onClick={() => completeRegistration.mutate()}
                          disabled={completeRegistration.isPending}
                          data-testid="button-complete-registration"
                        >
                          {completeRegistration.isPending
                            ? "Completing..."
                            : `Complete Registration (${registeredVehicles.length} vehicle${registeredVehicles.length > 1 ? "s" : ""} added)`}
                        </Button>
                      )}
                    </div>
                  </form>
                </Form>
              </CardContent>
            </Card>
          )}

          {/* Step 4: Success Message */}
          {step === "success" && customerData && vehicleData && (
            <Card
              data-testid="card-success"
              className="bg-green-50 dark:bg-green-900/20"
            >
              <CardHeader>
                <div className="flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-12 h-12 text-green-600 dark:text-green-400" />
                </div>
                <CardTitle className="text-center text-2xl">
                  Registration Successful!
                </CardTitle>
                <CardDescription className="text-center">
                  Your vehicle has been registered successfully
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg space-y-3">
                  <div className="text-center">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Your Reference ID
                    </p>
                    <p
                      className="text-3xl font-bold text-blue-600 dark:text-blue-400"
                      data-testid="text-reference-code"
                    >
                      {customerData.referenceCode}
                    </p>
                  </div>

                  <div className="border-t pt-4 mt-4">
                    <h3 className="font-semibold mb-2">Customer Details:</h3>
                    <p data-testid="text-customer-name">
                      Name: {customerData.fullName}
                    </p>
                    <p data-testid="text-customer-mobile">
                      Mobile: {customerData.mobileNumber}
                    </p>
                    <p data-testid="text-customer-email">
                      Email: {customerData.email}
                    </p>
                  </div>

                  <div className="border-t pt-4 mt-4">
                    <h3 className="font-semibold mb-2">Vehicle Details:</h3>
                    <p data-testid="text-vehicle-number">
                      {vehicleData.vehicleNumber
                        ? `Registration Number: ${vehicleData.vehicleNumber}`
                        : vehicleData.chassisNumber
                          ? `Chassis Number: ${vehicleData.chassisNumber}`
                          : "Vehicle Number: Not provided"}
                    </p>
                    <p data-testid="text-vehicle-info">
                      {vehicleData.vehicleBrand} {vehicleData.vehicleModel}
                    </p>
                    {vehicleData.yearOfPurchase && (
                      <p>Year: {vehicleData.yearOfPurchase}</p>
                    )}
                  </div>
                </div>

                <div className="text-center text-sm text-gray-600 dark:text-gray-400">
                  <p>
                    You will receive SMS, WhatsApp, and Email confirmations
                    shortly.
                  </p>
                  <p className="mt-2">
                    We'll notify you about offers, services & discounts soon!
                  </p>
                </div>

                <div
                  className="grid grid-cols-2 gap-2 sm:grid-cols-5"
                  data-testid="next-steps"
                >
                  {[
                    ["Inquiry", "/inquiries"],
                    ["Quotation", "/quotations"],
                    ["Invoice", "/invoices"],
                    ["Advance payment", "/advance-payments"],
                    ["Warranty", "/warranty-claims"],
                  ].map(([label, href]) => (
                    <Link key={href} href={href}>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                      >
                        {label}
                      </Button>
                    </Link>
                  ))}
                </div>

                <Button
                  onClick={() => {
                    // Reset all state
                    setStep("customer");
                    setCustomerId("");
                    setOtp("");
                    setOtpInput("");
                    setCustomerData(null);
                    setVehicleData(null);
                    setRegisteredVehicles([]);
                    setSelectedBrand("");
                    setSelectedModel("");
                    setAvailableParts([]);

                    // Reset forms
                    customerForm.reset();
                    vehicleForm.reset();

                    console.log(
                      "✅ Form reset - Ready for new customer registration",
                    );
                  }}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-6 text-lg shadow-lg"
                  data-testid="button-register-another"
                >
                  Register Another Customer
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </ScreenshotProtection>
  );
}

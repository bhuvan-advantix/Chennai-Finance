import { z } from 'zod';

// Basic Types
const UUID = z.string().uuid();
const DateString = z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)); // ISO or YYYY-MM-DD
const CycleEnum = z.enum(['MORNING', 'EVENING']);
const PaymentTypeEnum = z.enum(['EMI', 'INTEREST', 'PRINCIPAL']);

// --- Customer Schemas ---
export const CreateCustomerSchema = z.object({
    name: z.string().min(1, "Name is required").max(100),
    phone: z.string().regex(/^\d{10}$/, "Phone must be 10 digits").optional().or(z.literal('')),
    agentId: z.string().min(1).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
}).strict();

export const UpdateCustomerSchema = CreateCustomerSchema.partial();

// --- Loan Schemas ---
export const CreateLoanSchema = z.object({
    customerId: z.string().min(1, "Customer ID is required"),
    loanType: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
    principal: z.number().positive("Principal must be positive"),
    interestRate: z.number().min(0, "Interest rate cannot be negative"),
    tenureDays: z.number().positive().optional(),
    tenureMonths: z.number().positive().optional(),
    startDate: DateString.optional(),
    status: z.enum(['ACTIVE', 'CLOSED', 'DEFAULTED']).default('ACTIVE'),
}).strict().superRefine((data, ctx) => {
    if (data.loanType === 'DAILY' && !data.tenureDays) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Tenure Days is required for Daily Loans",
            path: ["tenureDays"]
        });
    }
    if (data.loanType === 'MONTHLY' && !data.tenureMonths) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Tenure Months is required for Monthly Loans",
            path: ["tenureMonths"]
        });
    }
});

// --- Collection Schemas ---
export const CreateCollectionSchema = z.object({
    loanId: z.string().min(1, "Loan ID is required"),
    amount: z.coerce.number().nonnegative("Amount cannot be negative"),
    cycle: CycleEnum.default('MORNING'),
    paymentType: PaymentTypeEnum.optional().default('EMI'),
    date: DateString.optional(),
}).strict();

export const SyncCollectionsSchema = z.object({
    collections: z.array(z.object({
        loanId: z.string().min(1),
        amount: z.coerce.number(),
        cycle: CycleEnum.optional(),
        paymentType: PaymentTypeEnum.optional().default('EMI'),
        date: DateString.optional(),
    }))
});

// --- Auth Schemas ---
export const LoginSchema = z.object({
    username: z.string().min(1),
    password: z.string().min(1),
});

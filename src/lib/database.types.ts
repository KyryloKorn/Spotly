
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: never
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "amount_cents": number,"attendance": Database["public"]['Enums']["attendance"] | null,"cancel_hours": number,"cancelled_at": string | null,"cancelled_by": string | null,"checkout_session_id": string | null,"code": string,"confirmed_at": string | null,"created_at": string,"currency": string,"discount_cents": number,"guests": number,"hold_expires_at": string,"id": string,"period": unknown,"price_cents": number,"spot_id": number,"status": Database["public"]['Enums']["booking_status"],"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents"?: never,"attendance"?: Database["public"]['Enums']["attendance"] | null,"cancel_hours"?: number,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"checkout_session_id"?: string | null,"code"?: string,"confirmed_at"?: string | null,"created_at"?: string,"currency": string,"discount_cents"?: number,"guests": number,"hold_expires_at": string,"id"?: string,"period": unknown,"price_cents": number,"spot_id": number,"status"?: Database["public"]['Enums']["booking_status"],"user_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: never,"attendance"?: Database["public"]['Enums']["attendance"] | null,"cancel_hours"?: number,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"checkout_session_id"?: string | null,"code"?: string,"confirmed_at"?: string | null,"created_at"?: string,"currency"?: string,"discount_cents"?: number,"guests"?: number,"hold_expires_at"?: string,"id"?: string,"period"?: unknown,"price_cents"?: number,"spot_id"?: number,"status"?: Database["public"]['Enums']["booking_status"],"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_spot_id_fkey"
      columns: ["spot_id"]
isOneToOne: false
      referencedRelation: "spots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"closed_days": {
                  Row: {
                    "day": string,"reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"reason"?: string | null
                  }
                  Update: {
                    "day"?: string,"reason"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"current_period_end": string,"ends_at": string | null,"id": string,"status": string,"stripe_subscription_id": string,"synced_at": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"current_period_end": string,"ends_at"?: string | null,"id"?: string,"status": string,"stripe_subscription_id": string,"synced_at"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"current_period_end"?: string,"ends_at"?: string | null,"id"?: string,"status"?: string,"stripe_subscription_id"?: string,"synced_at"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"opening_hours": {
                  Row: {
                    "closes": string,"opens": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "closes": string,"opens": string,"weekday": number
                  }
                  Update: {
                    "closes"?: string,"opens"?: string,"weekday"?: number
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "amount_cents": number,"booking_id": string | null,"currency": string,"id": string,"is_demo": boolean,"kind": Database["public"]['Enums']["payment_kind"],"membership_id": string | null,"paid_at": string,"returned_by_hand_cents": number,"returned_by_hand_checked_at": string | null,"stripe_invoice_id": string | null,"stripe_payment_intent_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"booking_id"?: string | null,"currency": string,"id"?: string,"is_demo"?: boolean,"kind": Database["public"]['Enums']["payment_kind"],"membership_id"?: string | null,"paid_at"?: string,"returned_by_hand_cents"?: number,"returned_by_hand_checked_at"?: string | null,"stripe_invoice_id"?: string | null,"stripe_payment_intent_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"booking_id"?: string | null,"currency"?: string,"id"?: string,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["payment_kind"],"membership_id"?: string | null,"paid_at"?: string,"returned_by_hand_cents"?: number,"returned_by_hand_checked_at"?: string | null,"stripe_invoice_id"?: string | null,"stripe_payment_intent_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"role": Database["public"]['Enums']["user_role"],"stripe_customer_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"name": string,"role"?: Database["public"]['Enums']["user_role"],"stripe_customer_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"role"?: Database["public"]['Enums']["user_role"],"stripe_customer_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"refunds": {
                  Row: {
                    "amount_cents": number,"created_at": string,"id": string,"is_returned": boolean,"payment_id": string,"reason": Database["public"]['Enums']["refund_reason"],"settled_at": string | null,"status": Database["public"]['Enums']["refund_status"],"stripe_refund_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"id"?: string,"is_returned"?: never,"payment_id": string,"reason": Database["public"]['Enums']["refund_reason"],"settled_at"?: string | null,"status"?: Database["public"]['Enums']["refund_status"],"stripe_refund_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"id"?: string,"is_returned"?: never,"payment_id"?: string,"reason"?: Database["public"]['Enums']["refund_reason"],"settled_at"?: string | null,"status"?: Database["public"]['Enums']["refund_status"],"stripe_refund_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: true
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "booking_window_days": number,"cancel_hours": number,"currency": string,"hold_minutes": number,"id": boolean,"member_discount_percent": number,"member_window_days": number,"slot_minutes": number,"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_window_days"?: number,"cancel_hours"?: number,"currency"?: string,"hold_minutes"?: number,"id"?: boolean,"member_discount_percent"?: number,"member_window_days"?: number,"slot_minutes"?: number,"time_zone"?: string
                  }
                  Update: {
                    "booking_window_days"?: number,"cancel_hours"?: number,"currency"?: string,"hold_minutes"?: number,"id"?: boolean,"member_discount_percent"?: number,"member_window_days"?: number,"slot_minutes"?: number,"time_zone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"spots": {
                  Row: {
                    "active": boolean,"features": (Database["public"]['Enums']["spot_feature"])[],"height": number,"id": number,"max_minutes": number,"min_minutes": number,"name": string,"price_cents": number,"price_type": Database["public"]['Enums']["price_type"],"seats": number,"shape": Database["public"]['Enums']["spot_shape"],"type": Database["public"]['Enums']["spot_type"],"width": number,"x": number,"y": number,"zone_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"features"?: (Database["public"]['Enums']["spot_feature"])[],"height": number,"id"?: never,"max_minutes": number,"min_minutes": number,"name": string,"price_cents": number,"price_type": Database["public"]['Enums']["price_type"],"seats": number,"shape"?: Database["public"]['Enums']["spot_shape"],"type": Database["public"]['Enums']["spot_type"],"width": number,"x": number,"y": number,"zone_id": number
                  }
                  Update: {
                    "active"?: boolean,"features"?: (Database["public"]['Enums']["spot_feature"])[],"height"?: number,"id"?: never,"max_minutes"?: number,"min_minutes"?: number,"name"?: string,"price_cents"?: number,"price_type"?: Database["public"]['Enums']["price_type"],"seats"?: number,"shape"?: Database["public"]['Enums']["spot_shape"],"type"?: Database["public"]['Enums']["spot_type"],"width"?: number,"x"?: number,"y"?: number,"zone_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "spots_zone_id_fkey"
      columns: ["zone_id"]
isOneToOne: false
      referencedRelation: "zones"
      referencedColumns: ["id"]
    }
                  ]
                },"stripe_events": {
                  Row: {
                    "id": string,"received_at": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"received_at"?: string,"type": string
                  }
                  Update: {
                    "id"?: string,"received_at"?: string,"type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"zones": {
                  Row: {
                    "id": number,"map_height": number,"map_width": number,"name": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"map_height": number,"map_width": number,"name": string,"position"?: number
                  }
                  Update: {
                    "id"?: never,"map_height"?: number,"map_width"?: number,"name"?: string,"position"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "abandon_hold":
{ Args: { "p_booking_id": string }; Returns: boolean
                           },
"admin_cancel_booking":
{ Args: { "p_admin_id": string,"p_booking_id": string }; Returns: {
              "refund_id": string,"refunded": boolean
            }[]
                           },
"attach_checkout":
{ Args: { "p_booking_id": string,"p_session_id": string }; Returns: boolean
                           },
"cancel_booking":
{ Args: { "p_booking_id": string,"p_expect_refund": boolean,"p_user_id": string }; Returns: {
              "refund_id": string,"refunded": boolean
            }[]
                           },
"confirm_payment":
{ Args: { "p_amount_cents": number,"p_booking_id": string,"p_currency": string,"p_event_id": string,"p_payment_intent_id": string,"p_session_id": string }; Returns: {
              "outcome": string,"refund_id": string
            }[]
                           },
"count_attempt":
{ Args: { "p_key": string,"p_limit": number,"p_seconds": number }; Returns: boolean
                           },
"create_hold":
{ Args: { "p_guests": number,"p_minutes": number,"p_spot_id": number,"p_start": string,"p_user_id": string }; Returns: {
              "amount_cents": number,
"attendance": Database["public"]['Enums']["attendance"] | null,
"cancel_hours": number,
"cancelled_at": string | null,
"cancelled_by": string | null,
"checkout_session_id": string | null,
"code": string,
"confirmed_at": string | null,
"created_at": string,
"currency": string,
"discount_cents": number,
"guests": number,
"hold_expires_at": string,
"id": string,
"period": unknown,
"price_cents": number,
"spot_id": number,
"status": Database["public"]['Enums']["booking_status"],
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"expire_checkout":
{ Args: { "p_event_id": string,"p_session_id": string }; Returns: boolean
                           },
"expire_holds":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"get_availability":
{ Args: { "p_date": string }; Returns: {
              "ends_at": string,"spot_id": number,"starts_at": string
            }[]
                           },
"get_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_problems":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_cents": number,"booking_code": string,"currency": string,"detail": string,"kind": string,"person": string,"refund_id": string,"since": string,"spot": string
            }[]
                           },
"payment_totals":
{ Args: { "p_from"?: string,"p_kind"?: Database["public"]['Enums']["payment_kind"],"p_refunded"?: boolean,"p_search"?: string,"p_to"?: string }; Returns: {
              "paid_cents": number,"payments": number,"refunded_cents": number
            }[]
                           },
"quote_booking":
{ Args: { "p_guests": number,"p_minutes": number,"p_spot_id": number,"p_start": string }; Returns: {
              "currency": string,"discount_cents": number,"price_cents": number
            }[]
                           },
"record_hand_refunds":
{ Args: { "p_asked_at": string,"p_invoice_id": string,"p_payment_intent_id": string,"p_returned_cents": number }; Returns: string
                           },
"record_membership_payment":
{ Args: { "p_amount_cents": number,"p_currency": string,"p_invoice_id": string,"p_membership_id": string,"p_paid_at": string }; Returns: boolean
                           },
"record_refund":
{ Args: { "p_event_id": string,"p_refund_id": string,"p_status": Database["public"]['Enums']["refund_status"],"p_stripe_refund_id": string }; Returns: boolean
                           },
"record_stripe_check":
{ Args: { "p_admin_id": string,"p_result": Json }; Returns: undefined
                           },
"release_hold":
{ Args: { "p_booking_id": string,"p_user_id": string }; Returns: boolean
                           },
"save_stripe_customer":
{ Args: { "p_customer_id": string,"p_user_id": string }; Returns: string
                           },
"search_bookings":
{ Args: { "p_search"?: string,"p_state"?: string }; Returns: {
              "amount_cents": number,
"attendance": Database["public"]['Enums']["attendance"] | null,
"cancel_hours": number,
"cancelled_at": string | null,
"cancelled_by": string | null,
"checkout_session_id": string | null,
"code": string,
"confirmed_at": string | null,
"created_at": string,
"currency": string,
"discount_cents": number,
"guests": number,
"hold_expires_at": string,
"id": string,
"period": unknown,
"price_cents": number,
"spot_id": number,
"status": Database["public"]['Enums']["booking_status"],
"user_id": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: false
        isSetofReturn: true
      } },
"search_payments":
{ Args: { "p_from"?: string,"p_kind"?: Database["public"]['Enums']["payment_kind"],"p_refunded"?: boolean,"p_search"?: string,"p_to"?: string }; Returns: {
              "amount_cents": number,
"booking_id": string | null,
"currency": string,
"id": string,
"is_demo": boolean,
"kind": Database["public"]['Enums']["payment_kind"],
"membership_id": string | null,
"paid_at": string,
"returned_by_hand_cents": number,
"returned_by_hand_checked_at": string | null,
"stripe_invoice_id": string | null,
"stripe_payment_intent_id": string | null,
"user_id": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "payments"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_attendance":
{ Args: { "p_admin_id": string,"p_attendance": Database["public"]['Enums']["attendance"],"p_booking_id": string }; Returns: undefined
                           },
"set_closed_day":
{ Args: { "p_admin_id": string,"p_closed": boolean,"p_day": string,"p_reason": string }; Returns: undefined
                           },
"set_user_role":
{ Args: { "p_email": string,"p_role": Database["public"]['Enums']["user_role"] }; Returns: boolean
                           },
"settle_refund":
{ Args: { "p_admin_id": string,"p_refund_id": string }; Returns: undefined
                           },
"sync_membership":
{ Args: { "p_customer_id": string,"p_ends_at": string,"p_event_id": string,"p_event_type": string,"p_period_end": string,"p_status": string,"p_subscription_id": string,"p_synced_at": string }; Returns: string
                           },
"update_opening_hours":
{ Args: { "p_admin_id": string,"p_hours": Json }; Returns: undefined
                           },
"update_settings":
{ Args: { "p_admin_id": string,"p_booking_window_days": number,"p_cancel_hours": number,"p_member_discount_percent": number,"p_member_window_days": number }; Returns: undefined
                           },
"update_spot":
{ Args: { "p_active": boolean,"p_admin_id": string,"p_features": (Database["public"]['Enums']["spot_feature"])[],"p_name": string,"p_price_cents": number,"p_seats": number,"p_spot_id": number }; Returns: undefined
                           }
          }
          Enums: {
            "attendance": "arrived"|"no_show","booking_status": "held"|"confirmed"|"cancelled"|"expired","payment_kind": "booking"|"membership","price_type": "fixed"|"hourly","refund_reason": "customer_cancelled"|"admin_cancelled"|"late_payment","refund_status": "requested"|"succeeded"|"failed","spot_feature": "window"|"power"|"quiet","spot_shape": "rect"|"round","spot_type": "table"|"workspace"|"room","user_role": "customer"|"viewer"|"admin"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "attendance": ["arrived", "no_show"],"booking_status": ["held", "confirmed", "cancelled", "expired"],"payment_kind": ["booking", "membership"],"price_type": ["fixed", "hourly"],"refund_reason": ["customer_cancelled", "admin_cancelled", "late_payment"],"refund_status": ["requested", "succeeded", "failed"],"spot_feature": ["window", "power", "quiet"],"spot_shape": ["rect", "round"],"spot_type": ["table", "workspace", "room"],"user_role": ["customer", "viewer", "admin"]
          }
        }
} as const

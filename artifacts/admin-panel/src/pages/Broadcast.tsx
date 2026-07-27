import React, { useState } from "react";
import { useSendBroadcast } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Radio, Send, Loader2 } from "lucide-react";

export default function Broadcast() {
  const [message, setMessage] = useState("");
  const sendBroadcast = useSendBroadcast();

  const handleSend = () => {
    if (!message.trim()) {
      toast.error("Повідомлення не може бути порожнім");
      return;
    }

    if (!confirm("Ви впевнені, що хочете надіслати це повідомлення всім користувачам?")) {
      return;
    }

    sendBroadcast.mutate({ data: { message } }, {
      onSuccess: (result) => {
        toast.success(`Розсилку завершено. Надіслано: ${result.sent}, Помилок: ${result.failed}`);
        setMessage("");
      },
      onError: () => {
        toast.error("Виникла помилка під час розсилки");
      }
    });
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Розсилка</h1>
        <p className="text-muted-foreground mt-1">Надіслати повідомлення всім користувачам бота.</p>
      </div>

      <Card className="border-primary/20 shadow-[0_0_15px_rgba(245,158,11,0.05)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-primary" />
            Створити повідомлення
          </CardTitle>
          <CardDescription>
            Це повідомлення отримають всі користувачі бота, які не заблокували його. 
            Підтримується стандартна розмітка Telegram (Markdown/HTML залежно від налаштувань бота).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Textarea 
            placeholder="Введіть текст повідомлення..."
            className="min-h-[200px] text-base font-sans"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          
          <div className="flex justify-end">
            <Button 
              size="lg" 
              onClick={handleSend} 
              disabled={!message.trim() || sendBroadcast.isPending}
              className="w-full sm:w-auto"
            >
              {sendBroadcast.isPending ? (
                <Loader2 className="h-5 w-5 mr-2 animate-spin" />
              ) : (
                <Send className="h-5 w-5 mr-2" />
              )}
              Відправити всім
            </Button>
          </div>
        </CardContent>
      </Card>
      
      {sendBroadcast.isSuccess && sendBroadcast.data && (
        <Card className="bg-success/10 border-success/20">
          <CardContent className="p-4 flex justify-between items-center text-sm font-medium">
            <span className="text-success">Останній результат розсилки:</span>
            <div className="flex gap-4">
              <span className="text-foreground">Успішно: <span className="text-success">{sendBroadcast.data.sent}</span></span>
              <span className="text-foreground">Не вдалося: <span className="text-destructive">{sendBroadcast.data.failed}</span></span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

from pydantic import BaseModel
from datetime import datetime
from typing import Optional

class SensorData(BaseModel):
    temperatura: float
    humedad: float
    luz: float
    timestamp: Optional[datetime] = None

class SensorResponse(BaseModel):
    id: int
    temperatura: float
    humedad: float
    luz: float
    timestamp: datetime
    
    class Config:
        from_attributes = True

import React from "react";
import styled from "styled-components";

interface CustomConfirmProps {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  isOpen: boolean;
}

const Backdrop = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1400;
`;

const Modal = styled.div`
  background-color: ${({ theme }) => theme.componentBackground || theme.background || "#fff"};
  color: ${({ theme }) => theme.text || "#000"};
  border: 1px solid ${({ theme }) => theme.neutral3}44;
  padding: 20px;
  border-radius: 10px;
  max-width: 380px;
  width: 90%;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  text-align: center;
`;

const Message = styled.p`
  margin-bottom: 20px;
  font-size: 15px;
  line-height: 1.45;
  white-space: pre-line;
`;

const ButtonContainer = styled.div`
  display: flex;
  justify-content: space-around;
`;

const ConfirmButton = styled.button`
  background-color: #007bff;
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 16px;
  &:hover {
    background-color: #0056b3;
  }
`;

const CancelButton = styled.button`
  background-color: #6c757d;
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 16px;
  &:hover {
    background-color: #545b62;
  }
`;

const CustomConfirm: React.FC<CustomConfirmProps> = ({ message, onConfirm, onCancel, isOpen }) => {
  if (!isOpen) return null;

  return (
    <Backdrop onClick={onCancel}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Message>{message}</Message>
        <ButtonContainer>
          <CancelButton onClick={onCancel}>Cancel</CancelButton>
          <ConfirmButton onClick={onConfirm}>Confirm</ConfirmButton>
        </ButtonContainer>
      </Modal>
    </Backdrop>
  );
};

export default CustomConfirm;
